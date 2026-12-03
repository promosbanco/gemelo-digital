from __future__ import annotations

import argparse
import json
import logging
from datetime import date, datetime, timedelta, timezone
from typing import Any

import httpx

from jobs.db import get_env_required, get_supabase, http_request_with_retry
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.strava_coach")

RUN_TYPES = {"Run", "TrailRun", "VirtualRun"}

COACH_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "coach_summary": {
            "type": "STRING",
            "description": "Resumen breve en español (máximo 220 caracteres) para enviar en notificación Push.",
        },
        "adjustments": {
            "type": "ARRAY",
            "description": "Ajustes concretos para las sesiones futuras del plan.",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "plan_id": {"type": "STRING", "description": "UUID de la sesión en training_plan."},
                    "should_adapt": {"type": "BOOLEAN"},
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
    "required": ["coach_summary", "adjustments"],
}


def refresh_strava_access_token(client: httpx.Client) -> str:
    client_id = get_env_required("STRAVA_CLIENT_ID")
    client_secret = get_env_required("STRAVA_CLIENT_SECRET")
    refresh_token = get_env_required("STRAVA_REFRESH_TOKEN")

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
    return str(access_token)


def fetch_recent_strava_runs(client: httpx.Client, access_token: str, days: int = 30) -> list[dict[str, Any]]:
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


def sync_new_runs(strava_runs: list[dict[str, Any]]) -> list[dict[str, Any]]:
    supabase = get_supabase()
    existing_res = supabase.table("running_activities").select("strava_id").execute()
    existing_ids = {int(row["strava_id"]) for row in (existing_res.data or [])}

    inserted_runs: list[dict[str, Any]] = []
    for act in strava_runs:
        strava_id = int(act["id"])
        if strava_id in existing_ids:
            continue

        distance_km = round(float(act.get("distance") or 0.0) / 1000.0, 3)
        moving_time_sec = int(act.get("moving_time") or 0)
        avg_pace_sec_km = (
            round(moving_time_sec / distance_km, 2)
            if distance_km > 0 and moving_time_sec > 0
            else None
        )
        activity_date = act.get("start_date") or datetime.now(timezone.utc).isoformat()

        record = {
            "strava_id": strava_id,
            "name": str(act.get("name") or "Carrera Strava"),
            "activity_date": activity_date,
            "distance_km": distance_km,
            "moving_time_sec": moving_time_sec,
            "avg_pace_sec_km": avg_pace_sec_km,
            "avg_hr": act.get("average_heartrate"),
            "max_hr": act.get("max_heartrate"),
            "elevation_gain": act.get("total_elevation_gain"),
        }
        res = supabase.table("running_activities").insert(record).execute()
        if res.data:
            inserted_runs.append(res.data[0])

        # Marcar como completada la sesión del plan que coincida con la fecha de la carrera
        run_day = str(act.get("start_date_local") or activity_date)[:10]
        supabase.table("training_plan").update({"status": "completed"}).eq("planned_date", run_day).in_(
            "status", ["planned", "adapted"]
        ).execute()

    return inserted_runs


def ask_gemini_to_adapt_plan(
    client: httpx.Client,
    recent_activities: list[dict[str, Any]],
    upcoming_plan: list[dict[str, Any]],
) -> dict[str, Any]:
    gemini_api_key = get_env_required("GEMINI_API_KEY")
    endpoint = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"gemini-3.5-flash-lite:generateContent?key={gemini_api_key}"
    )

    system_prompt = (
        "Eres un entrenador experto de running y fisiólogo deportivo. "
        "Analiza las carreras de las últimas 4 semanas (distancia, ritmo, pulso medio/máximo, desnivel y notas de sensaciones RPE) "
        "junto con los próximos entrenamientos planificados. "
        "Detecta señales de fatiga acumulada, sobrecarga cardiovascular o buena asimilación. "
        "Si conviene ajustar alguna sesión futura (bajar volumen/intensidad o mantener/progresar), marca should_adapt=true "
        "y devuelve nuevos valores coherentes junto con ai_adaptation_reason claro en español. "
        "No inventes plan_id: usa exclusivamente los UUID proporcionados."
    )

    user_context = {
        "today": date.today().isoformat(),
        "recent_4_weeks_activities": recent_activities,
        "upcoming_training_plan": upcoming_plan,
    }

    resp = http_request_with_retry(
        client,
        "POST",
        endpoint,
        headers={"Content-Type": "application/json"},
        json={
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": json.dumps(user_context, ensure_ascii=False)}]}],
            "generationConfig": {
                "temperature": 0.2,
                "responseMimeType": "application/json",
                "responseSchema": COACH_RESPONSE_SCHEMA,
            },
        },
        retries=3,
    )
    resp.raise_for_status()
    payload = resp.json()
    raw_text = payload["candidates"][0]["content"]["parts"][0]["text"]
    return json.loads(raw_text)


def run_strava_coach(force_adapt: bool = False) -> int:
    supabase = get_supabase()

    with httpx.Client(timeout=httpx.Timeout(25.0, connect=10.0)) as client:
        access_token = refresh_strava_access_token(client)
        strava_runs = fetch_recent_strava_runs(client, access_token, days=30)
        logger.info("Carreras obtenidas de Strava (últimos 30d): %d", len(strava_runs))

        new_runs = sync_new_runs(strava_runs)
        logger.info("Nuevas carreras guardadas en Supabase: %d", len(new_runs))

        if not new_runs and not force_adapt:
            logger.info("No hay carreras nuevas desde la última ejecución. Sin cambios.")
            return 0

        four_weeks_ago = (datetime.now(timezone.utc) - timedelta(days=28)).isoformat()
        recent_res = (
            supabase.table("running_activities")
            .select("name, activity_date, distance_km, moving_time_sec, avg_pace_sec_km, avg_hr, max_hr, elevation_gain, rpe_notes")
            .gte("activity_date", four_weeks_ago)
            .order("activity_date", desc=True)
            .execute()
        )
        recent_activities = recent_res.data or []

        today_str = date.today().isoformat()
        plan_res = (
            supabase.table("training_plan")
            .select("id, planned_date, session_type, description, target_distance_km, target_pace, status")
            .gte("planned_date", today_str)
            .in_("status", ["planned", "adapted"])
            .order("planned_date", desc=False)
            .limit(7)
            .execute()
        )
        upcoming_plan = plan_res.data or []

        if not upcoming_plan:
            if new_runs:
                last_run = new_runs[0]
                send_push_notification(
                    title="🏃 Carrera sincronizada de Strava",
                    body=f"{last_run['name']}: {float(last_run['distance_km']):.2f} km registrados.",
                    url="./?tab=running",
                    tag="strava-sync",
                )
            return 0

        advice = ask_gemini_to_adapt_plan(client, recent_activities, upcoming_plan)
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

        summary = advice.get("coach_summary") or (
            f"Entreno analizado: {adapted_count} sesiones adaptadas en tu plan."
        )
        send_push_notification(
            title="🏃 Entrenador IA: Plan actualizado",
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
