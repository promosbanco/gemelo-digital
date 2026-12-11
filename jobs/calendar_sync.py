from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from jobs.db import get_env_optional, get_supabase

logger = logging.getLogger("jobs.calendar_sync")


def _parse_iso(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except ValueError:
        return None


def sync_google_calendar(days_back: int = 2, days_ahead: int = 90) -> dict[str, Any]:
    """Sincronización bidireccional segura entre Supabase agenda_events y Google Calendar."""
    webhook_url = get_env_optional("GOOGLE_CAL_WEBHOOK_URL")
    webhook_secret = get_env_optional("GOOGLE_CAL_WEBHOOK_SECRET")
    if not webhook_url or not webhook_secret:
        logger.info("GOOGLE_CAL_WEBHOOK_URL/SECRET no configurados; omitiendo sync.")
        return {"ok": True, "skipped": True, "pushed": 0, "pulled": 0, "updated": 0, "deleted": 0}

    supabase = get_supabase()
    now_dt = datetime.now(timezone.utc)
    yesterday_iso = (now_dt - timedelta(days=days_back)).isoformat()
    max_window_dt = now_dt + timedelta(days=max(1, days_ahead - 1))
    max_window_iso = max_window_dt.isoformat()

    pushed = 0
    pulled = 0
    updated = 0
    deleted = 0

    with httpx.Client(follow_redirects=True, timeout=httpx.Timeout(15.0, connect=8.0)) as client:
        # 1. Subir eventos locales pendientes hacia Google Calendar
        unsynced = (
            supabase.table("agenda_events")
            .select("id, title, event_date, notes")
            .eq("synced_google_cal", False)
            .gte("event_date", yesterday_iso)
            .limit(20)
            .execute()
            .data
            or []
        )
        for row in unsynced:
            start_dt = _parse_iso(row.get("event_date"))
            if not start_dt:
                continue
            end_dt = start_dt + timedelta(hours=1)
            try:
                resp = client.post(
                    webhook_url,
                    json={
                        "action": "create",
                        "title": row["title"],
                        "startIso": start_dt.isoformat(),
                        "endIso": end_dt.isoformat(),
                        "description": row.get("notes") or "",
                        "secret": webhook_secret,
                    },
                )
                data = resp.json() if resp.status_code == 200 else {}
                if data.get("ok") and data.get("eventId"):
                    supabase.table("agenda_events").update(
                        {"synced_google_cal": True, "google_event_id": data["eventId"]}
                    ).eq("id", row["id"]).execute()
                    pushed += 1
            except Exception as exc:
                logger.warning("No se pudo subir evento '%s' a Google Calendar: %s", row.get("title"), exc)

        # 2. Descargar eventos desde Google Calendar mediante GET (seguro aunque Apps Script sea v1)
        try:
            resp = client.get(
                webhook_url,
                params={
                    "action": "list",
                    "secret": webhook_secret,
                    "daysBack": days_back,
                    "daysAhead": days_ahead,
                },
            )
            payload = resp.json()
        except Exception as exc:
            logger.info("Lectura GET de Google Calendar no disponible aún (%s). Actualiza Apps Script v2.", exc)
            return {
                "ok": True,
                "needs_apps_script_update": True,
                "pushed": pushed,
                "pulled": 0,
                "updated": 0,
                "deleted": 0,
            }

        if not payload.get("ok") or not isinstance(payload.get("events"), list):
            return {
                "ok": True,
                "needs_apps_script_update": not payload.get("version"),
                "pushed": pushed,
                "pulled": 0,
                "updated": 0,
                "deleted": 0,
            }

        local_synced = (
            supabase.table("agenda_events")
            .select("id, title, event_date, notes, google_event_id")
            .not_.is_("google_event_id", "null")
            .gte("event_date", yesterday_iso)
            .lte("event_date", max_window_iso)
            .execute()
            .data
            or []
        )
        local_by_gid = {str(r["google_event_id"]): r for r in local_synced if r.get("google_event_id")}
        seen_gids: set[str] = set()

        id_occurrences: dict[str, int] = {}
        for g_ev in payload["events"]:
            raw_id = str(g_ev.get("eventId") or "").strip()
            if raw_id:
                id_occurrences[raw_id] = id_occurrences.get(raw_id, 0) + 1

        for g_ev in payload["events"]:
            raw_gid = str(g_ev.get("eventId") or "").strip()
            start_dt = _parse_iso(g_ev.get("startIso"))
            if not raw_gid or not start_dt:
                continue
            start_iso = start_dt.isoformat()
            gid = f"{raw_gid}__{start_iso[:10]}" if id_occurrences.get(raw_gid, 0) > 1 else raw_gid
            seen_gids.add(gid)

            title = str(g_ev.get("title") or "(Sin título)").strip()
            notes = str(g_ev.get("description") or "").strip() or None

            existing = local_by_gid.get(gid)
            if existing:
                ex_dt = _parse_iso(existing.get("event_date"))
                same_date = ex_dt is not None and abs((ex_dt - start_dt).total_seconds()) < 60
                if existing.get("title") != title or not same_date or (existing.get("notes") or None) != notes:
                    upd_payload: dict[str, Any] = {
                        "title": title,
                        "event_date": start_iso,
                        "notes": notes,
                        "synced_google_cal": True,
                    }
                    if not same_date:
                        upd_payload["notified_at"] = None
                    supabase.table("agenda_events").update(upd_payload).eq("id", existing["id"]).execute()
                    updated += 1
            else:
                try:
                    supabase.table("agenda_events").insert(
                        {
                            "title": title,
                            "event_date": start_iso,
                            "notes": notes,
                            "synced_google_cal": True,
                            "google_event_id": gid,
                        }
                    ).execute()
                    pulled += 1
                except Exception as exc:
                    logger.debug("Omitiendo inserción duplicada %s: %s", gid, exc)

        for gid, local_row in local_by_gid.items():
            if gid in seen_gids:
                continue
            ev_dt = _parse_iso(local_row.get("event_date"))
            if ev_dt and (now_dt - timedelta(hours=1)) <= ev_dt <= max_window_dt:
                supabase.table("agenda_events").delete().eq("id", local_row["id"]).execute()
                deleted += 1

    logger.info("Sync Google Calendar: pushed=%d pulled=%d updated=%d deleted=%d", pushed, pulled, updated, deleted)
    return {
        "ok": True,
        "needs_apps_script_update": False,
        "pushed": pushed,
        "pulled": pulled,
        "updated": updated,
        "deleted": deleted,
    }


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    sync_google_calendar()
