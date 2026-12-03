from __future__ import annotations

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
