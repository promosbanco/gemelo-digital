from __future__ import annotations

import argparse
import json
import logging
from typing import Any

from pywebpush import WebPushException, webpush

from jobs.db import get_env_required, get_supabase

logger = logging.getLogger("jobs.send_push")


def _format_claims_sub(raw_email: str) -> str:
    cleaned = raw_email.strip()
    if cleaned.startswith("mailto:") or cleaned.startswith("https://"):
        return cleaned
    return f"mailto:{cleaned}"


def send_push_notification(
    title: str,
    body: str,
    *,
    url: str = "./",
    tag: str = "gemelo-digital",
    data: dict[str, Any] | None = None,
) -> dict[str, int]:
    """Envía una notificación Web Push a todas las suscripciones activas y limpia las expiradas."""
    vapid_private_key = get_env_required("VAPID_PRIVATE_KEY")
    vapid_claims_email = _format_claims_sub(get_env_required("VAPID_CLAIMS_EMAIL"))

    supabase = get_supabase()
    res = supabase.table("push_subscriptions").select("id, endpoint, p256dh, auth").execute()
    subscriptions = res.data or []

    if not subscriptions:
        logger.info("No hay suscripciones en push_subscriptions. Notificación omitida: %s", title)
        return {"total": 0, "sent": 0, "removed": 0, "failed": 0}

    payload = json.dumps(
        {
            "title": title,
            "body": body,
            "url": url,
            "tag": tag,
            "data": data or {},
        },
        ensure_ascii=False,
    )

    sent = 0
    removed = 0
    failed = 0

    for sub in subscriptions:
        subscription_info = {
            "endpoint": sub["endpoint"],
            "keys": {
                "p256dh": sub["p256dh"],
                "auth": sub["auth"],
            },
        }
        try:
            webpush(
                subscription_info=subscription_info,
                data=payload,
                vapid_private_key=vapid_private_key,
                vapid_claims={"sub": vapid_claims_email},
                ttl=3600,
                timeout=15,
            )
            sent += 1
        except WebPushException as exc:
            status_code = exc.response.status_code if exc.response is not None else None
            if status_code in (404, 410):
                logger.info("Suscripción expirada (HTTP %s). Eliminando id=%s", status_code, sub["id"])
                try:
                    supabase.table("push_subscriptions").delete().eq("id", sub["id"]).execute()
                    removed += 1
                except Exception as del_exc:
                    logger.error("No se pudo eliminar suscripción expirada %s: %s", sub["id"], del_exc)
                    failed += 1
            else:
                logger.error("Error enviando Web Push a %s (HTTP %s): %s", sub["id"], status_code, exc)
                failed += 1
        except Exception as exc:
            logger.error("Error inesperado enviando Web Push a %s: %s", sub["id"], exc)
            failed += 1

    logger.info(
        "Web Push '%s' -> total=%d, enviadas=%d, limpiadas=%d, fallidas=%d",
        title,
        len(subscriptions),
        sent,
        removed,
        failed,
    )
    return {"total": len(subscriptions), "sent": sent, "removed": removed, "failed": failed}


def main() -> int:
    parser = argparse.ArgumentParser(description="Enviar notificación Web Push de prueba.")
    parser.add_argument("--title", default="Gemelo Digital", help="Título de la notificación")
    parser.add_argument("--body", default="Notificación de prueba desde GitHub Actions / CLI.", help="Cuerpo")
    parser.add_argument("--url", default="./", help="URL a abrir al pulsar")
    args = parser.parse_args()

    result = send_push_notification(args.title, args.body, url=args.url)
    logger.info("Resultado envío Push: %s", result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
