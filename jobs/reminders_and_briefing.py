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


def run_reminders(dry_run: bool = False) -> int:
    try:
        sync_google_calendar()
    except Exception as exc:
        logger.warning("Sync calendario previo a recordatorios falló: %s", exc)

    supabase = get_supabase()
    now_utc = datetime.now(timezone.utc)
    soon_utc = now_utc + timedelta(minutes=45)
    lookback_utc = now_utc - timedelta(hours=2)

    sent_count = 0

    # 1. Recordatorios de agenda próximos (próximos 45 min)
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
        local_hhmm = ev_dt.astimezone(MADRID_TZ).strftime("%H:%M")
        title = f"📅 En breve: {ev['title']}"
        body = f"A las {local_hhmm}" + (f" · {ev['notes']}" if ev.get("notes") else "")
        logger.info("Recordatorio evento -> %s (%s)", title, body)
        if not dry_run:
            send_push_notification(title=title, body=body, url="./?tab=agenda", tag=f"agenda-{ev['id']}")
            try:
                supabase.table("agenda_events").update({"notified_at": now_utc.isoformat()}).eq("id", ev["id"]).execute()
            except Exception as exc:
                if not _is_missing_col_error(exc):
                    logger.warning("No se pudo actualizar notified_at en agenda_events: %s", exc)
        sent_count += 1

    # 2. Recordatorios de notas con remind_at vencido o inminente
    notes = (
        supabase.table("inbox_notes")
        .select("*")
        .eq("done", False)
        .not_.is_("remind_at", "null")
        .gte("remind_at", lookback_utc.isoformat())
        .lte("remind_at", (now_utc + timedelta(minutes=10)).isoformat())
        .execute()
        .data
        or []
    )
    for note in notes:
        if note.get("notified_at"):
            continue
        title = "⏰ Recordatorio pendiente"
        body = str(note.get("content") or "Tienes una nota programada.")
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
    target_hour = int(get_env_optional("BRIEFING_HOUR_MADRID", "8") or "8")
    if not force and now_madrid.hour != target_hour:
        logger.info(
            "Hora actual en Madrid %02d:%02d != %02d:00. Esperando al cron exacto.",
            now_madrid.hour,
            now_madrid.minute,
            target_hour,
        )
        return 0

    try:
        sync_google_calendar()
    except Exception as exc:
        logger.warning("Sync calendario previo a briefing falló: %s", exc)

    supabase = get_supabase()
    today_madrid = now_madrid.date().isoformat()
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

    formatted_events = [
        {
            "time": _parse_iso(e["event_date"]).astimezone(MADRID_TZ).strftime("%H:%M") if _parse_iso(e.get("event_date")) else "",
            "title": e["title"],
        }
        for e in events_today
    ]

    briefing_title = f"☀️ Tu día hoy · {now_madrid.strftime('%d/%m')}"
    briefing_body = ""

    schema = {
        "type": "OBJECT",
        "properties": {
            "push_title": {"type": "STRING", "description": "Máx 45 caracteres."},
            "push_body": {"type": "STRING", "description": "Resumen ultra conciso en español (máx 210 caracteres) de citas de hoy, notas pendientes y próximo entreno."},
        },
        "required": ["push_title", "push_body"],
    }

    context = {
        "today_madrid": today_madrid,
        "events_today": formatted_events,
        "pending_notes": pending_notes,
        "upcoming_training": upcoming_plan,
        "recent_deals": recent_deals,
        "running_goal": MIGUEL_RUNNING_PROFILE["goal"],
    }

    try:
        with httpx.Client(timeout=httpx.Timeout(20.0, connect=8.0)) as client:
            res = call_gemini_json(
                client,
                system_prompt="Redacta una notificación Push matutina ultra concisa y práctica para Miguel en español.",
                user_payload=json.dumps(context, ensure_ascii=False),
                response_schema=schema,
                temperature=0.2,
            )
            briefing_title = str(res.get("push_title") or briefing_title)[:50]
            briefing_body = str(res.get("push_body") or "")[:240]
    except Exception as exc:
        logger.warning("Gemini fallback para briefing diario: %s", exc)
        parts: list[str] = []
        if formatted_events:
            ev_txt = ", ".join(f"{e['time']} {e['title']}" for e in formatted_events[:2])
            parts.append(f"Agenda: {ev_txt}")
        else:
            parts.append("Agenda libre hoy")
        if pending_notes:
            parts.append(f"{len(pending_notes)} notas pendientes")
        if upcoming_plan:
            nxt = upcoming_plan[0]
            parts.append(f"Próx entreno ({nxt['planned_date']}): {nxt['session_type']}")
        briefing_body = " · ".join(parts)

    logger.info("Daily briefing -> %s | %s", briefing_title, briefing_body)
    if not dry_run:
        send_push_notification(
            title=briefing_title,
            body=briefing_body,
            url="./?tab=voice&briefing=1",
            tag=f"daily-briefing-{today_madrid}",
            data={"date": today_madrid, "events": len(events_today), "notes": len(pending_notes)},
        )
    return 0


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description="Recordatorios y resumen diario Push.")
    parser.add_argument("--mode", choices=["reminders", "daily-briefing"], required=True)
    parser.add_argument("--force", action="store_true", help="Ignora comprobación de hora en daily-briefing.")
    parser.add_argument("--dry-run", action="store_true", help="Muestra la salida sin enviar Web Push.")
    args = parser.parse_args()

    if args.mode == "reminders":
        return run_reminders(dry_run=args.dry_run)
    return run_daily_briefing(force=args.force, dry_run=args.dry_run)


if __name__ == "__main__":
    raise SystemExit(main())
