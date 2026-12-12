from __future__ import annotations

import argparse
import json
import logging
from datetime import datetime, timedelta, timezone
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from jobs.calendar_sync import sync_google_calendar
from jobs.db import (
    MIGUEL_RUNNING_PROFILE,
    call_gemini_json,
    get_env_optional,
    get_supabase,
)
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.reminders_and_briefing")

MADRID_TZ = ZoneInfo("Europe/Madrid")


def _parse_iso(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def _is_missing_col_error(exc: Exception) -> bool:
    msg = str(exc)
    return "42703" in msg or "PGRST204" in msg or "notified_at" in msg or "does not exist" in msg


def _was_sent_today(supabase: Any, state_key: str, today_str: str) -> bool:
    try:
        res = supabase.table("app_integrations").select("config").eq("provider", state_key).limit(1).execute()
        rows = res.data or []
        if rows:
            cfg = rows[0].get("config") or {}
            return cfg.get("last_sent_date") == today_str
    except Exception:
        pass
    return False


def _mark_sent_today(supabase: Any, state_key: str, today_str: str) -> None:
    try:
        supabase.table("app_integrations").upsert(
            {
                "provider": state_key,
                "config": {
                    "last_sent_date": today_str,
                    "sent_at": datetime.now(timezone.utc).isoformat(),
                },
            },
            on_conflict="provider",
        ).execute()
    except Exception as exc:
        logger.debug("No se pudo guardar estado push %s: %s", state_key, exc)


def run_reminders(dry_run: bool = False) -> int:
    try:
        sync_google_calendar()
    except Exception as exc:
        logger.warning("Sync calendario previo a recordatorios falló: %s", exc)

    supabase = get_supabase()
    now_utc = datetime.now(timezone.utc)
    soon_utc = now_utc + timedelta(minutes=120)
    lookback_utc = now_utc - timedelta(hours=18)

    sent_count = 0

    # 1. Recordatorios de agenda próximos (próximos 120 min)
    events = (
        supabase.table("agenda_events")
        .select("*")
        .gte("event_date", (now_utc - timedelta(minutes=5)).isoformat())
        .lte("event_date", soon_utc.isoformat())
        .order("event_date", desc=False)
        .execute()
        .data
        or []
    )
    for ev in events:
        if ev.get("notified_at"):
            continue
        ev_dt = _parse_iso(ev.get("event_date"))
        if not ev_dt:
            continue
        local_dt = ev_dt.astimezone(MADRID_TZ)
        # No lanzar aviso Push "En breve (2h antes)" para eventos de día completo (00:00 exactas)
        if local_dt.hour == 0 and local_dt.minute == 0:
            continue
        local_hhmm = local_dt.strftime("%H:%M")
        title = f"📅 {local_hhmm} · {str(ev['title'])[:40]}"
        body = (str(ev.get("notes") or "").strip() or "En breve")[:80]
        logger.info("Recordatorio evento -> %s (%s)", title, body)
        if not dry_run:
            send_push_notification(title=title, body=body, url="./?tab=agenda", tag=f"agenda-{ev['id']}")
            try:
                supabase.table("agenda_events").update({"notified_at": now_utc.isoformat()}).eq("id", ev["id"]).execute()
            except Exception as exc:
                if not _is_missing_col_error(exc):
                    logger.warning("No se pudo actualizar notified_at en agenda_events: %s", exc)
        sent_count += 1

    # 2. Recordatorios de notas con remind_at vencido o inminente (ventana amplia de 18h por retrasos de cron)
    notes = (
        supabase.table("inbox_notes")
        .select("*")
        .eq("done", False)
        .not_.is_("remind_at", "null")
        .gte("remind_at", lookback_utc.isoformat())
        .lte("remind_at", (now_utc + timedelta(minutes=20)).isoformat())
        .execute()
        .data
        or []
    )
    for note in notes:
        if note.get("notified_at"):
            continue
        title = "⏰ Recordatorio"
        body = str(note.get("content") or "Nota pendiente.")[:90]
        logger.info("Recordatorio nota -> %s: %s", title, body)
        if not dry_run:
            send_push_notification(title=title, body=body, url="./?tab=agenda", tag=f"note-{note['id']}")
            try:
                supabase.table("inbox_notes").update({"notified_at": now_utc.isoformat()}).eq("id", note["id"]).execute()
            except Exception as exc:
                if not _is_missing_col_error(exc):
                    logger.warning("No se pudo actualizar notified_at en inbox_notes: %s", exc)
        sent_count += 1

    logger.info("Recordatorios procesados: %d", sent_count)
    return 0


def run_daily_briefing(force: bool = False, dry_run: bool = False) -> int:
    now_madrid = datetime.now(MADRID_TZ)
    today_madrid = now_madrid.date().isoformat()
    supabase = get_supabase()

    if not force:
        if not (7 <= now_madrid.hour <= 15):
            logger.info(
                "Hora actual en Madrid %02d:%02d fuera de ventana matutina (07-15h). Omitiendo.",
                now_madrid.hour,
                now_madrid.minute,
            )
            return 0
        if _was_sent_today(supabase, "push_state_daily_briefing", today_madrid):
            logger.info("Briefing diario ya enviado hoy (%s). Omitiendo duplicado.", today_madrid)
            return 0

    try:
        sync_google_calendar()
    except Exception as exc:
        logger.warning("Sync calendario previo a briefing falló: %s", exc)
    start_day_utc = datetime(now_madrid.year, now_madrid.month, now_madrid.day, tzinfo=MADRID_TZ).astimezone(timezone.utc)
    end_day_utc = start_day_utc + timedelta(days=1)

    events_today = (
        supabase.table("agenda_events")
        .select("title, event_date, notes")
        .gte("event_date", start_day_utc.isoformat())
        .lt("event_date", end_day_utc.isoformat())
        .order("event_date", desc=False)
        .execute()
        .data
        or []
    )
    pending_notes = (
        supabase.table("inbox_notes")
        .select("content, category, remind_at")
        .eq("done", False)
        .order("created_at", desc=True)
        .limit(12)
        .execute()
        .data
        or []
    )
    upcoming_plan = (
        supabase.table("training_plan")
        .select("planned_date, session_type, description, target_distance_km, target_pace, status")
        .gte("planned_date", today_madrid)
        .in_("status", ["planned", "adapted"])
        .order("planned_date", desc=False)
        .limit(3)
        .execute()
        .data
        or []
    )
    latest_health: dict[str, Any] = {}
    try:
        health_rows = (
            supabase.table("health_daily_metrics")
            .select("metric_date, steps, sleep_hours, resting_hr, hrv_ms")
            .order("metric_date", desc=True)
            .limit(1)
            .execute()
            .data
            or []
        )
        if health_rows:
            latest_health = health_rows[0]
    except Exception:
        pass
    recent_deals: list[dict[str, Any]] = []
    try:
        recent_deals = (
            supabase.table("deal_findings")
            .select("title, price_text, store, temperature")
            .order("found_at", desc=True)
            .limit(4)
            .execute()
            .data
            or []
        )
    except Exception:
        pass

    def _fmt_ev_time(raw_iso: str | None) -> str:
        dt = _parse_iso(raw_iso)
        if not dt:
            return ""
        loc = dt.astimezone(MADRID_TZ)
        return "Todo el día" if (loc.hour == 0 and loc.minute == 0) else loc.strftime("%H:%M")

    formatted_events = [
        {
            "time": _fmt_ev_time(e.get("event_date")),
            "title": e["title"],
        }
        for e in events_today
    ]

    briefing_title = f"☀️ Hoy · {now_madrid.strftime('%d/%m')}"
    parts: list[str] = []
    if formatted_events:
        ev_items = [f"{e['time']} {e['title']}".strip() for e in formatted_events[:2]]
        ev_str = ", ".join(ev_items)
        if len(formatted_events) > 2:
            ev_str += f" (+{len(formatted_events) - 2})"
        parts.append(ev_str)
    today_plan = [p for p in upcoming_plan if str(p.get("planned_date") or "") == today_madrid]
    if today_plan:
        tp = today_plan[0]
        km_s = f" {tp['target_distance_km']} km" if tp.get("target_distance_km") else ""
        parts.append(f"🏃 {tp['session_type']}{km_s}")
    if pending_notes:
        parts.append(f"{len(pending_notes)} rec.")
    briefing_body = (" · ".join(parts) or "Agenda libre hoy.")[:100]

    logger.info("Daily briefing -> %s | %s", briefing_title, briefing_body)
    if not dry_run:
        res = send_push_notification(
            title=briefing_title,
            body=briefing_body,
            url="./?tab=voice&briefing=1",
            tag=f"daily-briefing-{today_madrid}",
            data={"date": today_madrid, "events": len(events_today), "notes": len(pending_notes)},
        )
        if res.get("sent", 0) > 0:
            _mark_sent_today(supabase, "push_state_daily_briefing", today_madrid)
    return 0


def run_evening_wrapup(force: bool = False, dry_run: bool = False) -> int:
    now_madrid = datetime.now(MADRID_TZ)
    today_madrid = now_madrid.date().isoformat()
    supabase = get_supabase()

    if not force:
        if not (19 <= now_madrid.hour <= 23):
            logger.info(
                "Hora actual en Madrid %02d:%02d fuera de ventana nocturna (19-23h). Omitiendo.",
                now_madrid.hour,
                now_madrid.minute,
            )
            return 0
        if _was_sent_today(supabase, "push_state_evening_wrapup", today_madrid):
            logger.info("Cierre nocturno ya enviado hoy (%s). Omitiendo duplicado.", today_madrid)
            return 0

    try:
        sync_google_calendar()
    except Exception as exc:
        logger.warning("Sync calendario previo a cierre nocturno falló: %s", exc)
    tomorrow_date = (now_madrid + timedelta(days=1)).date()
    tomorrow_str = tomorrow_date.isoformat()
    start_tom_utc = datetime(
        tomorrow_date.year, tomorrow_date.month, tomorrow_date.day, tzinfo=MADRID_TZ
    ).astimezone(timezone.utc)
    end_tom_utc = start_tom_utc + timedelta(days=1)

    pending_notes = (
        supabase.table("inbox_notes")
        .select("*")
        .eq("done", False)
        .order("created_at", desc=True)
        .limit(20)
        .execute()
        .data
        or []
    )
    today_urgent_tasks = [
        n
        for n in pending_notes
        if not n.get("is_shopping")
        and (n.get("priority") == "alta" or str(n.get("due_date") or "") == today_madrid)
    ]

    tomorrow_events = (
        supabase.table("agenda_events")
        .select("title, event_date, notes")
        .gte("event_date", start_tom_utc.isoformat())
        .lt("event_date", end_tom_utc.isoformat())
        .order("event_date", desc=False)
        .execute()
        .data
        or []
    )
    tomorrow_plan = (
        supabase.table("training_plan")
        .select("planned_date, session_type, target_distance_km, target_pace, status")
        .eq("planned_date", tomorrow_str)
        .in_("status", ["planned", "adapted"])
        .limit(2)
        .execute()
        .data
        or []
    )

    formatted_tomorrow = [
        {
            "time": _parse_iso(e["event_date"]).astimezone(MADRID_TZ).strftime("%H:%M")
            if _parse_iso(e.get("event_date"))
            else "",
            "title": e["title"],
        }
        for e in tomorrow_events
    ]

    wrap_title = "🌙 Mañana"
    parts: list[str] = []
    if formatted_tomorrow:
        ev0 = formatted_tomorrow[0]
        parts.append(f"{ev0['time']} {ev0['title']}".strip())
        if len(formatted_tomorrow) > 1:
            parts[-1] += f" (+{len(formatted_tomorrow) - 1})"
    if tomorrow_plan:
        parts.append(f"🏃 {tomorrow_plan[0]['session_type']}")
    if today_urgent_tasks:
        parts.append(f"{len(today_urgent_tasks)} pendientes")
    wrap_body = (" · ".join(parts) or "Mañana libre.")[:95]

    logger.info("Evening wrap-up -> %s | %s", wrap_title, wrap_body)
    if not dry_run:
        res = send_push_notification(
            title=wrap_title,
            body=wrap_body,
            url="./?tab=voice",
            tag=f"evening-wrapup-{today_madrid}",
            data={"date": today_madrid, "tomorrow_events": len(formatted_tomorrow)},
        )
        if res.get("sent", 0) > 0:
            _mark_sent_today(supabase, "push_state_evening_wrapup", today_madrid)
    return 0


def run_app_checkin(slot: str | None = None, force: bool = False, dry_run: bool = False) -> int:
    now_utc = datetime.now(timezone.utc)
    today_utc = now_utc.date().isoformat()
    resolved_slot = slot if slot in ("14", "22") else ("14" if now_utc.hour < 18 else "22")
    state_key = f"push_state_app_checkin_{resolved_slot}"

    supabase = get_supabase()
    if not force and _was_sent_today(supabase, state_key, today_utc):
        logger.info("Check-in %s:00 UTC ya enviado hoy (%s). Omitiendo.", resolved_slot, today_utc)
        return 0

    now_madrid = now_utc.astimezone(MADRID_TZ)
    target_date = now_madrid.date() if resolved_slot == "14" else (now_madrid + timedelta(days=1)).date()
    start_day_utc = datetime(target_date.year, target_date.month, target_date.day, tzinfo=MADRID_TZ).astimezone(timezone.utc)
    end_day_utc = start_day_utc + timedelta(days=1)

    events_count = 0
    next_event_txt = ""
    try:
        ev_rows = (
            supabase.table("agenda_events")
            .select("title, event_date")
            .gte("event_date", start_day_utc.isoformat())
            .lt("event_date", end_day_utc.isoformat())
            .order("event_date", desc=False)
            .limit(5)
            .execute()
            .data
            or []
        )
        events_count = len(ev_rows)
        if ev_rows:
            ev_dt = _parse_iso(ev_rows[0].get("event_date"))
            hhmm = ev_dt.astimezone(MADRID_TZ).strftime("%H:%M") if ev_dt else ""
            next_event_txt = f"{hhmm} {ev_rows[0].get('title', '')}".strip()
    except Exception as exc:
        logger.debug("Check-in agenda fallo: %s", exc)

    pending_notes = 0
    try:
        notes_rows = (
            supabase.table("inbox_notes")
            .select("id")
            .eq("done", False)
            .limit(50)
            .execute()
            .data
            or []
        )
        pending_notes = len(notes_rows)
    except Exception as exc:
        logger.debug("Check-in notas fallo: %s", exc)

    title = "✨ Tarde" if resolved_slot == "14" else "🌙 Noche"
    parts: list[str] = []
    if events_count == 1 and next_event_txt:
        parts.append(f"📅 {next_event_txt}")
    elif events_count > 1:
        parts.append(f"📅 {events_count} citas" + (f" ({next_event_txt})" if next_event_txt else ""))
    if pending_notes > 0:
        parts.append(f"⏰ {pending_notes} pendientes")
    body = (" · ".join(parts) or "Todo al día.")[:85]

    logger.info("App check-in (%s:00 UTC) -> %s | %s", resolved_slot, title, body)
    if not dry_run:
        res = send_push_notification(
            title=title,
            body=body,
            url="./",
            tag=f"app-checkin-{today_utc}-{resolved_slot}",
            data={"date_utc": today_utc, "slot": resolved_slot},
        )
        if res.get("sent", 0) > 0:
            _mark_sent_today(supabase, state_key, today_utc)
    return 0


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description="Recordatorios, resumen matutino, cierre nocturno y check-ins Push.")
    parser.add_argument("--mode", choices=["reminders", "daily-briefing", "evening-wrapup", "app-checkin"], required=True)
    parser.add_argument("--slot", choices=["14", "22"], default=None, help="Franja UTC opcional para app-checkin.")
    parser.add_argument("--force", action="store_true", help="Ignora comprobación de hora/duplicados.")
    parser.add_argument("--dry-run", action="store_true", help="Muestra la salida sin enviar Web Push.")
    args = parser.parse_args()

    if args.mode == "reminders":
        return run_reminders(dry_run=args.dry_run)
    if args.mode == "evening-wrapup":
        return run_evening_wrapup(force=args.force, dry_run=args.dry_run)
    if args.mode == "app-checkin":
        return run_app_checkin(slot=args.slot, force=args.force, dry_run=args.dry_run)
    return run_daily_briefing(force=args.force, dry_run=args.dry_run)


if __name__ == "__main__":
    raise SystemExit(main())
