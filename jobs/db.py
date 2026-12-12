from __future__ import annotations

import json
import logging
import os
import time
from pathlib import Path
from typing import Any

import httpx
from dotenv import load_dotenv
from supabase import Client, create_client

logger = logging.getLogger("jobs.db")

ROOT_DIR = Path(__file__).resolve().parent.parent
_ENV_LOADED = False
_SUPABASE_CLIENT: Client | None = None

GEMINI_PRO_MODELS = (
    "gemini-4-hydrogen",
    "gemini-3-flash-preview",
    "gemini-3.8-flash",
    "gemini-flash-latest",
)

GEMINI_MODELS = (
    "gemini-4-hydrogen",
    "gemini-3-flash-preview",
    "gemini-flash-latest",
    "gemini-3.8-flash",
)

MIGUEL_RUNNING_PROFILE: dict[str, Any] = {
    "race": "San Silvestre Vallecana 10K — 31 de diciembre de 2026",
    "goal": "Sub 45:00 (4:30–4:32/km) · Plan A: 45:15 · Plan B: 44:55",
    "reference": "Media Maratón Nocturna Móstoles a 5:01/km (95%)",
    "frequency": "2 días/semana (Martes calidad + Domingo tirada larga) ~25 km/sem + fuerza preventiva opcional Mié/Jue",
    "zones": {
        "Z2_facil": "5:30–5:50/km (RPE 4–5/10)",
        "Z3_controlado": "4:55–5:10/km (RPE 6–7/10)",
        "Z4_umbral": "4:38–4:45/km (RPE 7.5–8/10)",
        "ritmo_10K": "4:30–4:36/km (RPE 8.5–9/10)",
    },
    "rules": [
        "Plan B si solo sale 1 día: priorizar el martes (umbral / ritmo 10K).",
        "Pádel: evitar lunes y sábado; si juega en semana de carga, recortar 2–3 km la tirada larga del domingo.",
        "Semáforo molestias: Verde (<=3/10) -> -15-20% volumen Z2; Ámbar (4-5/10) -> bici/elíptica; Rojo -> parar.",
    ],
}


def get_env_optional(name: str, default: str = "") -> str:
    load_env()
    return os.getenv(name, default).strip()


def call_gemini_json(
    client: httpx.Client,
    *,
    system_prompt: str,
    user_payload: str,
    response_schema: dict[str, Any],
    temperature: float = 0.2,
    max_output_tokens: int = 4096,
    prefer_pro: bool = False,
) -> dict[str, Any]:
    """Llama a la cadena Gemini 4 / 3.x con Structured Output y filtrado de partes thought."""
    gemini_api_key = get_env_required("GEMINI_API_KEY")
    last_err: str = "Error desconocido en Gemini"
    models_chain = GEMINI_PRO_MODELS if prefer_pro else GEMINI_MODELS

    for model in models_chain:
        endpoint = (
            "https://generativelanguage.googleapis.com/v1beta/models/"
            f"{model}:generateContent?key={gemini_api_key}"
        )
        gen_cfg: dict[str, Any] = {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens,
            "responseMimeType": "application/json",
            "responseSchema": response_schema,
        }
        if prefer_pro and ("gemini-4-hydrogen" in model or "3-flash-preview" in model):
            gen_cfg["thinkingConfig"] = {"thinkingLevel": "high"}
        elif prefer_pro and ("3.8-flash" in model or "3.7-flash" in model):
            gen_cfg["thinkingConfig"] = {"thinkingLevel": "medium"}
        elif "flash-lite" in model:
            gen_cfg["thinkingConfig"] = {"thinkingLevel": "minimal"}

        try:
            resp = client.post(
                endpoint,
                headers={"Content-Type": "application/json"},
                json={
                    "system_instruction": {"parts": [{"text": system_prompt}]},
                    "contents": [{"role": "user", "parts": [{"text": user_payload}]}],
                    "generationConfig": gen_cfg,
                },
            )
            if resp.status_code in (400, 404, 429, 503):
                last_err = f"{model} HTTP {resp.status_code}: {resp.text[:200]}"
                logger.warning("Fallback desde %s (%s)", model, resp.status_code)
                continue
            resp.raise_for_status()
            payload = resp.json()
            cand = (payload.get("candidates") or [{}])[0]
            if cand.get("finishReason") == "MAX_TOKENS":
                last_err = f"{model}: JSON truncado (MAX_TOKENS)"
                logger.warning("Respuesta truncada en %s", model)
                continue
            parts = cand.get("content", {}).get("parts", [])
            raw_text = "".join(
                p.get("text", "")
                for p in parts
                if not p.get("thought") and isinstance(p.get("text"), str)
            ).strip()
            if raw_text.startswith("```"):
                raw_text = raw_text.lstrip("`")
                if raw_text.lower().startswith("json"):
                    raw_text = raw_text[4:]
                raw_text = raw_text.rstrip("`").strip()
            if not raw_text:
                last_err = f"{model}: respuesta vacía"
                continue
            return json.loads(raw_text)
        except Exception as exc:
            last_err = f"{model}: {exc}"
            logger.warning("Error llamando a %s: %s", model, exc)

    raise RuntimeError(f"Todos los modelos Gemini fallaron: {last_err}")


def load_env() -> None:
    """Carga variables desde `.env` en la raíz si existe."""
    global _ENV_LOADED
    if _ENV_LOADED:
        return
    env_path = ROOT_DIR / ".env"
    if env_path.exists():
        load_dotenv(env_path)
    _ENV_LOADED = True


def get_env_required(name: str) -> str:
    load_env()
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(f"Falta la variable de entorno obligatoria: {name}")
    return value


def get_supabase() -> Client:
    """Devuelve un cliente singleton de Supabase con service_role."""
    global _SUPABASE_CLIENT
    if _SUPABASE_CLIENT is not None:
        return _SUPABASE_CLIENT

    url = get_env_required("SUPABASE_URL")
    service_key = get_env_required("SUPABASE_SERVICE_ROLE_KEY")
    _SUPABASE_CLIENT = create_client(url, service_key)
    return _SUPABASE_CLIENT


def http_request_with_retry(
    client: httpx.Client,
    method: str,
    url: str,
    *,
    retries: int = 3,
    backoff_base: float = 1.5,
    retry_statuses: tuple[int, ...] = (429, 500, 502, 503, 504),
    **kwargs: Any,
) -> httpx.Response:
    """Ejecuta una petición HTTP con reintentos exponenciales ante errores transitorios."""
    last_exc: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            response = client.request(method, url, **kwargs)
            if response.status_code in retry_statuses and attempt < retries:
                delay = backoff_base ** attempt
                logger.warning(
                    "HTTP %d en %s (%s). Reintentando en %.1fs (intento %d/%d)...",
                    response.status_code,
                    url,
                    method,
                    delay,
                    attempt,
                    retries,
                )
                time.sleep(delay)
                continue
            return response
        except (httpx.TimeoutException, httpx.TransportError) as exc:
            last_exc = exc
            if attempt >= retries:
                break
            delay = backoff_base ** attempt
            logger.warning(
                "Error de red en %s (%s): %s. Reintentando en %.1fs...",
                url,
                method,
                exc,
                delay,
            )
            time.sleep(delay)

    raise RuntimeError(f"Error tras {retries} intentos en {method} {url}: {last_exc}")
