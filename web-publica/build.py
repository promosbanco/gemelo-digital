from __future__ import annotations

import argparse
import json
import logging
import os
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

try:
    import httpx
except ImportError:  # pragma: no cover
    httpx = None  # type: ignore[assignment]

try:
    from dotenv import load_dotenv
except ImportError:  # pragma: no cover
    load_dotenv = None

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("web-publica.build")

BASE_DIR = Path(__file__).resolve().parent
ROOT_DIR = BASE_DIR.parent
TEMPLATE_PATH = BASE_DIR / "template.html"
DIST_DIR = BASE_DIR / "dist"
OUTPUT_PATH = DIST_DIR / "index.html"

DEMO_CATALOG: list[dict[str, Any]] = [
    {
        "id": "demo-1",
        "category": "Cuentas Remuneradas",
        "name": "Cuenta Remunerada Trade Republic 3,25% TAE",
        "benefit_summary": "Intereses abonados mensualmente sin comisiones de mantenimiento y tarjeta virtual gratuita.",
        "net_value": 325,
        "affiliate_url": "https://ejemplo.com/afiliado/trade-republic",
        "conditions": "Remuneración hasta 50.000 €. Sin nómina obligatoria.",
        "is_active": True,
        "updated_at": "2026-12-03T06:00:00+00:00",
    },
    {
        "id": "demo-2",
        "category": "Tarjetas Cashback",
        "name": "Tarjeta Cashback 1% Saveback",
        "benefit_summary": "1% de devolución automática en compras diarias reinvertido en tu plan de ahorro.",
        "net_value": 180,
        "affiliate_url": "https://ejemplo.com/afiliado/saveback",
        "conditions": "Requiere plan de ahorro mensual mínimo de 50 €. Máximo 15 €/mes.",
        "is_active": True,
        "updated_at": "2026-12-02T06:00:00+00:00",
    },
    {
        "id": "demo-3",
        "category": "Bancos",
        "name": "Cuenta Online Sin Comisiones + Bono Nómina",
        "benefit_summary": "250 € netos de incentivo por domiciliar nómina y dos recibos durante 12 meses.",
        "net_value": 250,
        "affiliate_url": "https://ejemplo.com/afiliado/cuenta-nomina",
        "conditions": "Solo nuevos clientes con ingresos mínimos de 800 €/mes.",
        "is_active": True,
        "updated_at": "2026-12-01T06:00:00+00:00",
    },
    {
        "id": "demo-4",
        "category": "Crypto",
        "name": "Kraken Pro — Bono de bienvenida BTC",
        "benefit_summary": "Comisiones maker desde 0,16% y bono de 20 € en Bitcoin tras el primer depósito.",
        "net_value": 20,
        "affiliate_url": "https://ejemplo.com/afiliado/kraken",
        "conditions": "Nuevos usuarios verificados con primer volumen superior a 100 €.",
        "is_active": True,
        "updated_at": "2026-11-30T06:00:00+00:00",
    },
]


def load_environment() -> None:
    if load_dotenv is not None:
        env_file = ROOT_DIR / ".env"
        if env_file.exists():
            load_dotenv(env_file)


def fetch_published_catalog(supabase_url: str, supabase_key: str) -> list[dict[str, Any]]:
    if httpx is None:
        raise RuntimeError("Falta la dependencia 'httpx'. Ejecuta: pip install -r requirements.txt")

    endpoint = f"{supabase_url.rstrip('/')}/rest/v1/published_catalog"
    params = {
        "select": "id,category,name,benefit_summary,net_value,affiliate_url,conditions,is_active,updated_at",
        "is_active": "eq.true",
        "order": "net_value.desc.nullslast,updated_at.desc",
    }
    headers = {
        "apikey": supabase_key,
        "Authorization": f"Bearer {supabase_key}",
        "Accept": "application/json",
    }

    last_error: Exception | None = None
    with httpx.Client(timeout=httpx.Timeout(15.0, connect=8.0)) as client:
        for attempt in range(1, 4):
            try:
                response = client.get(endpoint, params=params, headers=headers)
                response.raise_for_status()
                data = response.json()
                if not isinstance(data, list):
                    raise ValueError("La respuesta de Supabase no es una lista JSON.")
                return data
            except (httpx.HTTPError, ValueError) as exc:
                last_error = exc
                wait_seconds = attempt * 2
                logger.warning(
                    "Intento %d/3 fallido leyendo published_catalog (%s). Reintentando en %ds...",
                    attempt,
                    exc,
                    wait_seconds,
                )
                time.sleep(wait_seconds)

    raise RuntimeError(f"No se pudo obtener published_catalog desde Supabase: {last_error}")


def format_euro_kpi(total: float) -> str:
    formatted = f"{total:,.0f}".replace(",", ".")
    return f"{formatted} €"


def build_html(items: list[dict[str, Any]]) -> str:
    if not TEMPLATE_PATH.exists():
        raise FileNotFoundError(f"No existe la plantilla: {TEMPLATE_PATH}")

    template = TEMPLATE_PATH.read_text(encoding="utf-8")

    total_count = len(items)
    categories = {str(item.get("category") or "General").strip() for item in items}
    total_net_value = sum(
        float(item["net_value"])
        for item in items
        if item.get("net_value") is not None
    )
    generated_at = datetime.now(timezone.utc).strftime("%d/%m/%Y %H:%M UTC")

    safe_json = json.dumps(items, ensure_ascii=False).replace("</", "<\\/")

    rendered = (
        template.replace("{{CATALOG_JSON}}", safe_json)
        .replace("{{TOTAL_COUNT}}", str(total_count))
        .replace("{{TOTAL_NET_VALUE}}", format_euro_kpi(total_net_value))
        .replace("{{CATEGORIES_COUNT}}", str(len(categories)))
        .replace("{{GENERATED_AT}}", generated_at)
    )
    return rendered


def main() -> int:
    parser = argparse.ArgumentParser(description="Compilador estático de web-publica.")
    parser.add_argument(
        "--demo",
        action="store_true",
        help="Compila usando datos de ejemplo locales sin conectar a Supabase.",
    )
    parser.add_argument(
        "--fallback-demo",
        action="store_true",
        help="Usa datos de ejemplo si faltan credenciales de Supabase; falla si las credenciales existen y falla la consulta.",
    )
    args = parser.parse_args()

    load_environment()

    if args.demo:
        logger.info("Modo --demo activo: usando %d ofertas de ejemplo.", len(DEMO_CATALOG))
        items = DEMO_CATALOG
    else:
        supabase_url = os.getenv("SUPABASE_URL", "").strip()
        supabase_key = (
            os.getenv("SUPABASE_ANON_KEY", "").strip()
            or os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
        )
        if not supabase_url or not supabase_key:
            if args.fallback_demo:
                logger.warning(
                    "Credenciales de Supabase no configuradas; usando catálogo demo para despliegue inicial."
                )
                items = DEMO_CATALOG
            else:
                raise RuntimeError(
                    "Faltan SUPABASE_URL y SUPABASE_ANON_KEY (o SUPABASE_SERVICE_ROLE_KEY) "
                    "para compilar web-publica."
                )
        else:
            items = fetch_published_catalog(supabase_url, supabase_key)
            logger.info("Leídas %d ofertas activas desde published_catalog.", len(items))

    html_output = build_html(items)
    DIST_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUT_PATH.write_text(html_output, encoding="utf-8")
    logger.info("Web estática generada correctamente en %s", OUTPUT_PATH)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
