from __future__ import annotations

import argparse
import json
import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any

import httpx

from jobs.db import (
    MIGUEL_RUNNING_PROFILE,
    call_gemini_json,
    get_env_optional,
    get_supabase,
    http_request_with_retry,
)
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.strava_coach")

RUN_TYPES = {"Run", "TrailRun", "VirtualRun"}

COACH_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "readiness_level": {"type": "STRING", "enum": ["optimo", "precaucion", "fatiga"]},
        "readiness_label": {"type": "STRING", "description": "Etiqueta corta de 2-4 palabras."},
        "coach_summary": {
            "type": "STRING",
            "description": "Resumen ultra corto en español (máximo 90 caracteres) para notificación Push sin paja.",
        },
        "coach_diagnosis": {
            "type": "STRING",
            "description": "Diagnóstico claro de 2 frases en español explicando estado y motivo de adaptación.",
        },
        "next_workout": {
            "type": "OBJECT",
            "properties": {
                "planned_date": {"type": "STRING"},
                "session_type": {"type": "STRING"},
                "warmup": {"type": "STRING"},
                "main_block": {"type": "STRING"},
                "cooldown": {"type": "STRING"},
                "target_distance_km": {"type": "NUMBER"},
                "target_pace": {"type": "STRING"},
                "target_hr_zone": {"type": "STRING"},
                "target_cadence": {"type": "STRING"},
                "key_focus": {"type": "STRING"},
                "adaptation_reason": {"type": "STRING"},
            },
            "required": [
                "planned_date",
                "session_type",
                "warmup",
                "main_block",
                "cooldown",
                "target_distance_km",
                "target_pace",
                "key_focus",
                "adaptation_reason",
            ],
        },
        "tips": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "icon": {"type": "STRING"},
                    "title": {"type": "STRING"},
                    "text": {"type": "STRING"},
                },
                "required": ["icon", "title", "text"],
            },
        },
        "adjustments": {
            "type": "ARRAY",
            "description": "Ajustes concretos para las sesiones futuras del plan.",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "plan_id": {"type": "STRING", "description": "UUID de la sesión en training_plan."},
                    "should_adapt": {"type": "BOOLEAN"},
                    "new_planned_date": {"type": "STRING"},
                    "new_session_type": {"type": "STRING"},
                    "new_description": {"type": "STRING"},
                    "new_target_distance_km": {"type": "NUMBER"},
                    "new_target_pace": {"type": "STRING"},
                    "ai_adaptation_reason": {
                        "type": "STRING",
                        "description": "Explicación clara en español del porqué del ajuste según carga, FC y sensaciones.",
                    },
                },
                "required": ["plan_id", "should_adapt", "ai_adaptation_reason"],
            },
        },
    },
    "required": ["readiness_level", "readiness_label", "coach_summary", "coach_diagnosis", "next_workout", "tips", "adjustments"],
}


def _clean_env(key: str) -> str:
    val = get_env_optional(key) or ""
    return "" if not val or val.startswith("tu_") else val


def load_strava_config(supabase: Any) -> dict[str, Any]:
    cfg: dict[str, Any] = {}
    cid = _clean_env("STRAVA_CLIENT_ID")
    csec = _clean_env("STRAVA_CLIENT_SECRET")
    rtok = _clean_env("STRAVA_REFRESH_TOKEN")
    if cid:
        cfg["client_id"] = cid
    if csec:
        cfg["client_secret"] = csec
    if rtok:
        cfg["refresh_token"] = rtok

    try:
        res = supabase.table("app_integrations").select("config").eq("provider", "strava").limit(1).execute()
        rows = res.data or []
        if rows and isinstance(rows[0].get("config"), dict):
            for k, v in rows[0]["config"].items():
                if isinstance(v, str):
                    if v.strip() and not v.strip().startswith("tu_"):
                        cfg[k] = v.strip()
                elif v is not None:
                    cfg[k] = v
    except Exception as exc:
        logger.debug("No se pudo leer app_integrations(strava): %s", exc)
    return cfg


def save_strava_config(supabase: Any, cfg: dict[str, Any]) -> None:
    try:
        supabase.table("app_integrations").upsert(
            {"provider": "strava", "config": cfg},
            on_conflict="provider",
        ).execute()
    except Exception as exc:
        logger.debug("No se pudo persistir app_integrations(strava): %s", exc)


def refresh_strava_access_token(client: httpx.Client, supabase: Any, cfg: dict[str, Any]) -> str:
    client_id = str(cfg.get("client_id") or "")
    client_secret = str(cfg.get("client_secret") or "")
    refresh_token = str(cfg.get("refresh_token") or "")

    resp = http_request_with_retry(
        client,
        "POST",
        "https://www.strava.com/oauth/token",
        data={
            "client_id": client_id,
            "client_secret": client_secret,
            "refresh_token": refresh_token,
            "grant_type": "refresh_token",
        },
        retries=3,
    )
    resp.raise_for_status()
    payload = resp.json()
    access_token = payload.get("access_token")
    if not access_token:
        raise RuntimeError("Strava no devolvió access_token al renovar el OAuth2.")

    updated_cfg = dict(cfg)
    if payload.get("refresh_token"):
        updated_cfg["refresh_token"] = str(payload["refresh_token"])
    updated_cfg["last_sync_at"] = datetime.now(timezone.utc).isoformat()
    if not updated_cfg.get("athlete_name") or updated_cfg.get("summit") is None:
        try:
            ath_resp = http_request_with_retry(
                client,
                "GET",
                "https://www.strava.com/api/v3/athlete",
                headers={"Authorization": f"Bearer {access_token}"},
                retries=1,
            )
            if ath_resp.status_code == 200:
                ath = ath_resp.json()
                updated_cfg["athlete_id"] = ath.get("id") or updated_cfg.get("athlete_id")
                full_name = " ".join(x for x in [ath.get("firstname"), ath.get("lastname")] if x).strip()
                if full_name:
                    updated_cfg["athlete_name"] = full_name
                updated_cfg["summit"] = bool(ath.get("summit"))
        except Exception:
            pass
    save_strava_config(supabase, updated_cfg)
    return str(access_token)


def fetch_recent_strava_runs(client: httpx.Client, access_token: str, days: int = 60) -> list[dict[str, Any]]:
    after_epoch = int((datetime.now(timezone.utc) - timedelta(days=days)).timestamp())
    resp = http_request_with_retry(
        client,
        "GET",
        "https://www.strava.com/api/v3/athlete/activities",
        headers={"Authorization": f"Bearer {access_token}"},
        params={"after": after_epoch, "per_page": 50},
        retries=3,
    )
    resp.raise_for_status()
    activities = resp.json()
    if not isinstance(activities, list):
        return []
    return [
        act
        for act in activities
        if (act.get("sport_type") in RUN_TYPES or act.get("type") in RUN_TYPES)
    ]


def normalize_strava_cadence(raw_cadence: Any) -> int | None:
    if raw_cadence is None:
        return None
    try:
        val = float(raw_cadence)
    except (TypeError, ValueError):
        return None
    if val <= 0:
        return None
    return round(val * 2) if val < 120 else round(val)


def downsample_streams(raw_streams: dict[str, Any], target_points: int = 100) -> dict[str, Any] | None:
    dist_arr = (raw_streams.get("distance") or {}).get("data") or []
    time_arr = (raw_streams.get("time") or {}).get("data") or []
    hr_arr = (raw_streams.get("heartrate") or {}).get("data") or []
    cad_arr = (raw_streams.get("cadence") or {}).get("data") or []
    watts_arr = (raw_streams.get("watts") or {}).get("data") or []
    alt_arr = (raw_streams.get("altitude") or {}).get("data") or []
    vel_arr = (raw_streams.get("velocity_smooth") or {}).get("data") or []

    total_len = max(len(dist_arr), len(time_arr), len(hr_arr), len(watts_arr))
    if total_len < 4:
        return None

    step = max(1, total_len // target_points)
    out_dist: list[float] = []
    out_pace: list[float | None] = []
    out_hr: list[int | None] = []
    out_watts: list[int | None] = []
    out_cad: list[int | None] = []
    out_alt: list[float | None] = []

    for i in range(0, total_len, step):
        d_m = float(dist_arr[i]) if i < len(dist_arr) else 0.0
        out_dist.append(round(d_m / 1000.0, 2))

        vel = float(vel_arr[i]) if i < len(vel_arr) and vel_arr[i] is not None else 0.0
        pace = round(1000.0 / vel, 1) if vel > 0.8 else None
        out_pace.append(pace if pace and pace < 720 else None)

        hr = float(hr_arr[i]) if i < len(hr_arr) and hr_arr[i] is not None else 0.0
        out_hr.append(round(hr) if hr > 40 else None)

        w = float(watts_arr[i]) if i < len(watts_arr) and watts_arr[i] is not None else 0.0
        out_watts.append(round(w) if w > 0 else None)

        cad = normalize_strava_cadence(cad_arr[i]) if i < len(cad_arr) else None
        out_cad.append(cad)

        alt = round(float(alt_arr[i]), 1) if i < len(alt_arr) and alt_arr[i] is not None else None
        out_alt.append(alt)

    return {
        "distance_km": out_dist,
        "pace_sec_km": out_pace,
        "hr": out_hr,
        "watts": out_watts,
        "cadence": out_cad,
        "altitude": out_alt,
    }


def format_strava_zones_payload(raw_zones: Any, detail: dict[str, Any]) -> dict[str, Any] | None:
    zones_list = raw_zones if isinstance(raw_zones, list) else []

    def _map_buckets(z_type: str) -> list[dict[str, Any]]:
        z_obj = next((z for z in zones_list if isinstance(z, dict) and z.get("type") == z_type), None)
        if not z_obj:
            return []
        buckets = z_obj.get("distribution_buckets") or []
        return [
            {
                "zone": idx + 1,
                "min": b.get("min"),
                "max": b.get("max"),
                "time_sec": round(float(b.get("time") or 0)),
            }
            for idx, b in enumerate(buckets)
            if isinstance(b, dict)
        ]

    hr_buckets = _map_buckets("heartrate")
    pace_buckets = _map_buckets("pace")
    raw_efforts = detail.get("best_efforts") or []
    best_efforts = [
        {
            "name": str(e.get("name")),
            "distance_m": float(e.get("distance") or 0),
            "time_sec": round(float(e.get("moving_time") or e.get("elapsed_time") or 0)),
            "pr_rank": e.get("pr_rank"),
        }
        for e in raw_efforts[:8]
        if isinstance(e, dict) and e.get("name") and (e.get("moving_time") or e.get("elapsed_time"))
    ]
    gear = detail.get("gear") if isinstance(detail.get("gear"), dict) else None
    gear_name = str(gear["name"]) if gear and gear.get("name") else None

    out: dict[str, Any] = {}
    if hr_buckets:
        out["heartrate"] = hr_buckets
    if pace_buckets:
        out["pace"] = pace_buckets
    if best_efforts:
        out["best_efforts"] = best_efforts
    if gear_name:
        out["gear_name"] = gear_name
    return out or None


def fetch_strava_activity_detail_and_streams(
    client: httpx.Client,
    access_token: str,
    strava_id: int,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None, dict[str, Any] | None]:
    headers = {"Authorization": f"Bearer {access_token}"}
    detail: dict[str, Any] | None = None
    streams: dict[str, Any] | None = None
    zones_raw: Any = None
    try:
        det_resp = http_request_with_retry(
            client,
            "GET",
            f"https://www.strava.com/api/v3/activities/{strava_id}",
            headers=headers,
            retries=2,
        )
        if det_resp.status_code == 200:
            detail = det_resp.json()
    except Exception as exc:
        logger.debug("Detalle Strava %s no disponible: %s", strava_id, exc)

    try:
        st_resp = http_request_with_retry(
            client,
            "GET",
            f"https://www.strava.com/api/v3/activities/{strava_id}/streams",
            headers=headers,
            params={
                "keys": "time,distance,heartrate,cadence,watts,altitude,velocity_smooth,grade_smooth",
                "key_by_type": "true",
            },
            retries=2,
        )
        if st_resp.status_code == 200:
            streams = downsample_streams(st_resp.json(), target_points=100)
    except Exception as exc:
        logger.debug("Streams Strava %s no disponibles: %s", strava_id, exc)

    try:
        zn_resp = http_request_with_retry(
            client,
            "GET",
            f"https://www.strava.com/api/v3/activities/{strava_id}/zones",
            headers=headers,
            retries=1,
        )
        if zn_resp.status_code == 200:
            zones_raw = zn_resp.json()
    except Exception as exc:
        logger.debug("Zonas Strava %s no disponibles: %s", strava_id, exc)

    hr_zones_json = format_strava_zones_payload(zones_raw, detail or {})
    return detail, streams, hr_zones_json


def sync_new_runs(
    client: httpx.Client,
    access_token: str,
    strava_runs: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    supabase = get_supabase()
    existing_res = supabase.table("running_activities").select("strava_id, streams_json, hr_zones_json").execute()
    existing_map = {
        int(row["strava_id"]): bool(row.get("streams_json")) and bool(row.get("hr_zones_json"))
        for row in (existing_res.data or [])
        if row.get("strava_id") is not None
    }

    inserted_runs: list[dict[str, Any]] = []
    enriched_existing = 0
    for act in strava_runs:
        strava_id = int(act["id"])
        already_exists = strava_id in existing_map
        is_rich = existing_map.get(strava_id, False)
        if already_exists and (is_rich or enriched_existing >= 8):
            continue

        detail, streams_json, hr_zones_json = fetch_strava_activity_detail_and_streams(client, access_token, strava_id)
        src = detail or act

        distance_km = round(float(src.get("distance") or 0.0) / 1000.0, 3)
        moving_time_sec = int(src.get("moving_time") or 0)
        if distance_km <= 0 or moving_time_sec <= 0:
            continue
        avg_pace_sec_km = round(moving_time_sec / distance_km, 2)
        activity_date = src.get("start_date") or datetime.now(timezone.utc).isoformat()

        raw_splits = src.get("splits_metric") or []
        splits_json = [
            {
                "split": sp.get("split"),
                "distance_km": round(float(sp.get("distance") or 0) / 1000.0, 2),
                "moving_time_sec": int(sp.get("moving_time") or sp.get("elapsed_time") or 0),
                "pace_sec_km": round(
                    float(sp.get("moving_time") or sp.get("elapsed_time") or 0)
                    / max(0.1, float(sp.get("distance") or 0) / 1000.0),
                    1,
                ),
                "gap_pace_sec_km": round(1000.0 / float(sp["average_grade_adjusted_speed"]), 1)
                if float(sp.get("average_grade_adjusted_speed") or 0) > 0.8
                else None,
                "avg_hr": round(sp["average_heartrate"]) if sp.get("average_heartrate") else None,
                "elev_diff": round(float(sp["elevation_difference"]), 1)
                if sp.get("elevation_difference") is not None
                else None,
                "pace_zone": sp.get("pace_zone"),
            }
            for sp in raw_splits
        ] or None

        resolved_cadence = normalize_strava_cadence(src.get("average_cadence"))
        if not resolved_cadence and isinstance(streams_json, dict):
            cad_vals = [c for c in (streams_json.get("cadence") or []) if isinstance(c, (int, float)) and c > 100]
            if cad_vals:
                resolved_cadence = round(sum(cad_vals) / len(cad_vals))

        record: dict[str, Any] = {
            "external_id": f"strava_{strava_id}",
            "strava_id": strava_id,
            "source": "strava",
            "name": str(src.get("name") or "Carrera Strava"),
            "activity_date": activity_date,
            "distance_km": distance_km,
            "moving_time_sec": moving_time_sec,
            "avg_pace_sec_km": avg_pace_sec_km,
            "avg_hr": src.get("average_heartrate"),
            "max_hr": src.get("max_heartrate"),
            "elevation_gain": src.get("total_elevation_gain"),
            "avg_watts": round(src["average_watts"]) if src.get("average_watts") else None,
            "weighted_avg_watts": round(src["weighted_average_watts"]) if src.get("weighted_average_watts") else None,
            "max_watts": round(src["max_watts"]) if src.get("max_watts") else None,
            "avg_cadence": resolved_cadence,
            "elev_high": round(src["elev_high"]) if src.get("elev_high") is not None else None,
            "elev_low": round(src["elev_low"]) if src.get("elev_low") is not None else None,
            "calories": round(src["calories"]) if src.get("calories") else None,
            "suffer_score": round(src["suffer_score"]) if src.get("suffer_score") is not None else None,
            "splits_json": splits_json,
            "hr_zones_json": hr_zones_json,
            "streams_json": streams_json,
            "device_name": src.get("device_name"),
        }
        res = supabase.table("running_activities").upsert(record, on_conflict="external_id").execute()
        if already_exists:
            enriched_existing += 1
        elif res.data:
            inserted_runs.append(res.data[0])

        # Marcar como completada la sesión del plan que coincida con la fecha de la carrera
        run_day = str(src.get("start_date_local") or activity_date)[:10]
        supabase.table("training_plan").update({"status": "completed"}).eq("planned_date", run_day).in_(
            "status", ["planned", "adapted"]
        ).execute()

    return inserted_runs


def ask_gemini_to_adapt_plan(
    client: httpx.Client,
    recent_activities: list[dict[str, Any]],
    upcoming_plan: list[dict[str, Any]],
    *,
    health_metrics: list[dict[str, Any]] | None = None,
    upcoming_agenda: list[dict[str, Any]] | None = None,
    pending_notes: list[dict[str, Any]] | None = None,
    twin_memory: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    days_to_race = max(0, (date(2026, 12, 31) - date.today()).days)
    system_prompt = (
        "Eres el mejor entrenador de running de élite del mundo, especialista en 10K y fisiología aplicada. "
        "Tu atleta es Miguel, objetivo San Silvestre Vallecana 10K (31 dic 2026) Sub 45:00 (4:30–4:32/km). "
        "IMPORTANTE: 'upcoming_training_plan' es SOLO la base inicial; adáptalo libremente (sesiones, ritmos, volumen e incluso fecha new_planned_date) "
        "según carreras recientes (ritmo, FC, potencia, cadencia, splits, RPE), sueño/HRV/pasos, agenda (pádel, viajes) y memoria personal. "
        "Devuelve readiness_level, readiness_label, coach_summary (<=90 chars), coach_diagnosis (2 frases llanas), "
        "next_workout claro, tips (3-4 consejos cortos accionables) y adjustments usando exclusivamente los UUID de plan_id proporcionados."
    )

    user_context = {
        "today": date.today().isoformat(),
        "days_to_race": days_to_race,
        "athlete_profile": MIGUEL_RUNNING_PROFILE,
        "recent_45d_activities": recent_activities,
        "recent_14d_health": health_metrics or [],
        "upcoming_14d_agenda": upcoming_agenda or [],
        "pending_notes": pending_notes or [],
        "twin_memory": twin_memory or [],
        "upcoming_training_plan": upcoming_plan,
    }

    return call_gemini_json(
        client,
        system_prompt=system_prompt,
        user_payload=json.dumps(user_context, ensure_ascii=False),
        response_schema=COACH_RESPONSE_SCHEMA,
        temperature=0.25,
        max_output_tokens=6144,
        prefer_pro=True,
    )


def run_strava_coach(force_adapt: bool = False) -> int:
    supabase = get_supabase()
    strava_cfg = load_strava_config(supabase)

    with httpx.Client(timeout=httpx.Timeout(35.0, connect=10.0)) as client:
        new_runs: list[dict[str, Any]] = []
        if strava_cfg.get("client_id") and strava_cfg.get("client_secret") and strava_cfg.get("refresh_token"):
            access_token = refresh_strava_access_token(client, supabase, strava_cfg)
            strava_runs = fetch_recent_strava_runs(client, access_token, days=60)
            logger.info("Carreras obtenidas de Strava (últimos 60d): %d", len(strava_runs))
            new_runs = sync_new_runs(client, access_token, strava_runs)
        else:
            logger.warning(
                "Credenciales Strava aún no vinculadas (ni en Secrets ni en app_integrations). "
                "Conecta Strava desde la PWA -> Running -> Conectar Strava."
            )

        logger.info("Nuevas carreras guardadas en Supabase: %d", len(new_runs))

        if not new_runs and not force_adapt:
            logger.info("No hay carreras nuevas desde la última ejecución. Sin cambios.")
            return 0

        forty_five_days_ago = (datetime.now(timezone.utc) - timedelta(days=45)).isoformat()
        recent_res = (
            supabase.table("running_activities")
            .select("name, activity_date, distance_km, moving_time_sec, avg_pace_sec_km, avg_hr, max_hr, elevation_gain, avg_watts, weighted_avg_watts, avg_cadence, avg_stride_length_m, ground_contact_time_ms, vertical_oscillation_cm, elev_high, calories, suffer_score, splits_json, hr_zones_json, rpe_notes")
            .gte("activity_date", forty_five_days_ago)
            .order("activity_date", desc=True)
            .execute()
        )
        recent_activities = recent_res.data or []

        today_str = date.today().isoformat()
        plan_res = (
            supabase.table("training_plan")
            .select("id, planned_date, session_type, description, target_distance_km, target_pace, status")
            .or_(f"planned_date.gte.{today_str},status.in.(planned,adapted)")
            .in_("status", ["planned", "adapted"])
            .order("planned_date", desc=False)
            .limit(12)
            .execute()
        )
        upcoming_plan = plan_res.data or []

        if not upcoming_plan:
            if new_runs:
                last_run = new_runs[0]
                send_push_notification(
                    title="🏃 Carrera guardada",
                    body=f"{last_run['name']}: {float(last_run['distance_km']):.2f} km",
                    url="./?tab=running",
                    tag="strava-sync",
                )
            return 0

        health_metrics = (
            supabase.table("health_daily_metrics")
            .select("metric_date, steps, sleep_hours, resting_hr, hrv_ms, weight_kg")
            .order("metric_date", desc=True)
            .limit(14)
            .execute()
            .data
            or []
        )
        in_14d = (datetime.now(timezone.utc) + timedelta(days=14)).isoformat()
        upcoming_agenda = (
            supabase.table("agenda_events")
            .select("title, event_date, notes")
            .gte("event_date", datetime.now(timezone.utc).isoformat())
            .lte("event_date", in_14d)
            .order("event_date", desc=False)
            .limit(15)
            .execute()
            .data
            or []
        )
        pending_notes = (
            supabase.table("inbox_notes")
            .select("content, category, due_date")
            .eq("done", False)
            .limit(15)
            .execute()
            .data
            or []
        )
        twin_memory = (
            supabase.table("twin_memory")
            .select("topic, content, category")
            .limit(25)
            .execute()
            .data
            or []
        )

        advice = ask_gemini_to_adapt_plan(
            client,
            recent_activities,
            upcoming_plan,
            health_metrics=health_metrics,
            upcoming_agenda=upcoming_agenda,
            pending_notes=pending_notes,
            twin_memory=twin_memory,
        )
        valid_ids = {row["id"] for row in upcoming_plan}
        adapted_count = 0

        for adj in advice.get("adjustments", []):
            plan_id = adj.get("plan_id")
            if plan_id not in valid_ids or not adj.get("should_adapt"):
                continue

            update_fields: dict[str, Any] = {
                "status": "adapted",
                "ai_adaptation_reason": adj.get("ai_adaptation_reason"),
            }
            if adj.get("new_planned_date"):
                update_fields["planned_date"] = str(adj["new_planned_date"])[:10]
            if adj.get("new_session_type"):
                update_fields["session_type"] = adj["new_session_type"]
            if adj.get("new_description"):
                update_fields["description"] = adj["new_description"]
            if adj.get("new_target_distance_km") is not None:
                update_fields["target_distance_km"] = adj["new_target_distance_km"]
            if adj.get("new_target_pace"):
                update_fields["target_pace"] = adj["new_target_pace"]

            supabase.table("training_plan").update(update_fields).eq("id", plan_id).execute()
            adapted_count += 1

        try:
            days_to_race = max(0, (date(2026, 12, 31) - date.today()).days)
            nw = advice.get("next_workout") or {}
            if isinstance(nw, dict):
                nw["days_to_race"] = days_to_race
            coach_state = {
                "readiness_level": advice.get("readiness_level", "optimo"),
                "readiness_label": advice.get("readiness_label", "Listo"),
                "coach_summary": advice.get("coach_summary", ""),
                "coach_diagnosis": advice.get("coach_diagnosis", ""),
                "adapted_count": adapted_count,
                "days_to_race": days_to_race,
                "next_workout": nw,
                "tips": (advice.get("tips") or [])[:4],
                "analyzed_at": datetime.now(timezone.utc).isoformat(),
                "model_used": "gemini-4-hydrogen",
            }
            supabase.table("app_integrations").upsert(
                {"provider": "running_coach_state", "config": coach_state},
                on_conflict="provider",
            ).execute()
        except Exception as exc:
            logger.debug("No se pudo guardar running_coach_state: %s", exc)

        summary = str(advice.get("coach_summary") or f"{adapted_count} sesiones adaptadas.")[:95]
        send_push_notification(
            title="🏃 Entreno actualizado" if adapted_count > 0 else "🏃 Entreno analizado",
            body=summary,
            url="./?tab=running",
            tag="strava-coach",
            data={"new_runs": len(new_runs), "adapted_sessions": adapted_count},
        )
        logger.info("Strava Coach completado. Sesiones adaptadas: %d", adapted_count)
        return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Sincronizador Strava + Entrenador IA Gemini.")
    parser.add_argument(
        "--force-adapt",
        action="store_true",
        help="Fuerza reevaluación de Gemini aunque no haya carreras nuevas.",
    )
    args = parser.parse_args()
    return run_strava_coach(force_adapt=args.force_adapt)


if __name__ == "__main__":
    raise SystemExit(main())
