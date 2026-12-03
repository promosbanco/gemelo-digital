from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timezone
from typing import Any
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup

from jobs.db import get_supabase, http_request_with_retry
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.price_radar")

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8",
}

STORE_SELECTORS: dict[str, list[str]] = {
    "amazon": [
        ".a-price .a-offscreen",
        "#priceblock_ourprice",
        "#priceblock_dealprice",
        "#corePriceDisplay_desktop_feature_div .a-offscreen",
    ],
    "pccomponentes": [
        "#precio-main",
        "[data-testid='normal-price']",
        ".priceBlock__price",
    ],
    "mediamarkt": [
        "[data-test='branded-price-whole-value']",
        "[data-test='product-price']",
    ],
    "decathlon": [
        ".vtmn-price",
        "[data-testid='product-price']",
    ],
    "elcorteingles": [
        ".price-sale",
        ".price._big",
        "meta[itemprop='price']",
    ],
}

GENERIC_SELECTORS = [
    "[itemprop='price']",
    "[data-price]",
    ".product-price",
    ".price-current",
    ".current-price",
    ".offer-price",
    ".price",
]

PRICE_NUMBER_RE = re.compile(r"(\d[\d.,\s]*\d|\d+)")


def parse_price_string(raw: str | int | float | None) -> float | None:
    """Normaliza precios en formato europeo (1.299,99 €) o anglosajón (1,299.99)."""
    if raw is None:
        return None
    if isinstance(raw, (int, float)):
        val = float(raw)
        return round(val, 2) if 0 < val < 1_000_000 else None

    text = str(raw).replace("\xa0", " ").strip()
    match = PRICE_NUMBER_RE.search(text)
    if not match:
        return None

    token = match.group(1).replace(" ", "")
    if "," in token and "." in token:
        if token.rfind(",") > token.rfind("."):
            normalized = token.replace(".", "").replace(",", ".")
        else:
            normalized = token.replace(",", "")
    elif "," in token:
        parts = token.split(",")
        if len(parts[-1]) == 3 and len(parts[0]) >= 1:
            normalized = token.replace(",", "")
        else:
            normalized = token.replace(",", ".")
    elif "." in token:
        parts = token.split(".")
        if len(parts[-1]) == 3 and len(parts[0]) >= 1:
            normalized = token.replace(".", "")
        else:
            normalized = token
    else:
        normalized = token

    try:
        value = float(normalized)
    except ValueError:
        return None

    if value <= 0 or value >= 1_000_000:
        return None
    return round(value, 2)


def _extract_from_json_ld(soup: BeautifulSoup) -> float | None:
    for script in soup.find_all("script", attrs={"type": "application/ld+json"}):
        raw_text = script.string or script.get_text()
        if not raw_text:
            continue
        try:
            payload = json.loads(raw_text)
        except json.JSONDecodeError:
            continue

        nodes: list[Any] = payload if isinstance(payload, list) else [payload]
        while nodes:
            node = nodes.pop(0)
            if isinstance(node, list):
                nodes.extend(node)
                continue
            if not isinstance(node, dict):
                continue

            if "@graph" in node and isinstance(node["@graph"], list):
                nodes.extend(node["@graph"])

            offers = node.get("offers")
            if isinstance(offers, dict):
                price = parse_price_string(offers.get("price") or offers.get("lowPrice"))
                if price is not None:
                    return price
            elif isinstance(offers, list):
                for offer in offers:
                    if isinstance(offer, dict):
                        price = parse_price_string(offer.get("price") or offer.get("lowPrice"))
                        if price is not None:
                            return price

            if "price" in node and str(node.get("@type", "")).lower() in ("offer", "aggregateoffer", "product"):
                price = parse_price_string(node.get("price"))
                if price is not None:
                    return price
    return None


def _extract_from_meta(soup: BeautifulSoup) -> float | None:
    meta_queries = [
        ("property", "product:price:amount"),
        ("property", "og:price:amount"),
        ("name", "twitter:data1"),
        ("itemprop", "price"),
    ]
    for attr_name, attr_val in meta_queries:
        tag = soup.find("meta", attrs={attr_name: attr_val})
        if tag and tag.get("content"):
            price = parse_price_string(tag.get("content"))
            if price is not None:
                return price
    return None


def extract_price_from_html(html: str, url: str, store: str | None = None) -> float | None:
    soup = BeautifulSoup(html, "html.parser")

    # 1. JSON-LD estructurado
    price = _extract_from_json_ld(soup)
    if price is not None:
        return price

    # 2. Meta tags estándar
    price = _extract_from_meta(soup)
    if price is not None:
        return price

    # 3. Selectores específicos por tienda
    domain_hint = (store or urlparse(url).netloc).lower()
    for store_key, selectors in STORE_SELECTORS.items():
        if store_key in domain_hint:
            for selector in selectors:
                for el in soup.select(selector):
                    candidate = el.get("content") or el.get("data-price") or el.get_text(" ", strip=True)
                    price = parse_price_string(candidate)
                    if price is not None:
                        return price

    # 4. Selectores genéricos
    for selector in GENERIC_SELECTORS:
        for el in soup.select(selector):
            candidate = el.get("content") or el.get("data-price") or el.get_text(" ", strip=True)
            price = parse_price_string(candidate)
            if price is not None:
                return price

    return None


def is_blocked_response(response: httpx.Response) -> bool:
    if response.status_code in (403, 429, 503):
        return True
    lower_body = response.text[:4000].lower()
    markers = ("captcha", "robot check", "are you a human", "cloudflare", "access denied")
    return any(marker in lower_body for marker in markers)


def check_prices() -> int:
    supabase = get_supabase()
    res = supabase.table("price_radar").select("*").eq("active", True).execute()
    items = res.data or []

    if not items:
        logger.info("No hay productos activos en price_radar.")
        return 0

    logger.info("Comprobando %d productos en price_radar...", len(items))
    notified_count = 0

    with httpx.Client(headers=DEFAULT_HEADERS, follow_redirects=True, timeout=httpx.Timeout(18.0, connect=8.0)) as client:
        for item in items:
            item_id = item["id"]
            name = item["product_name"]
            url = item["url"]
            target_price = float(item["target_price"])
            previous_price = float(item["last_price"]) if item.get("last_price") is not None else None
            now_iso = datetime.now(timezone.utc).isoformat()

            if "google.com/search" in url:
                logger.info("Omitiendo '%s': tiene URL de búsqueda genérica (%s). Edita la URL exacta en la PWA.", name, url)
                supabase.table("price_radar").update({"last_checked_at": now_iso}).eq("id", item_id).execute()
                continue

            try:
                response = http_request_with_retry(client, "GET", url, retries=2)
                if is_blocked_response(response):
                    logger.warning("Scraping bloqueado para '%s' (HTTP %d). Se omite limpiamente.", name, response.status_code)
                    supabase.table("price_radar").update({"last_checked_at": now_iso}).eq("id", item_id).execute()
                    continue

                if response.status_code >= 400:
                    logger.warning("Error HTTP %d leyendo '%s'.", response.status_code, name)
                    supabase.table("price_radar").update({"last_checked_at": now_iso}).eq("id", item_id).execute()
                    continue

                current_price = extract_price_from_html(response.text, url, item.get("store"))
                if current_price is None:
                    logger.info("No se pudo extraer el precio numérico de '%s' (%s).", name, url)
                    supabase.table("price_radar").update({"last_checked_at": now_iso}).eq("id", item_id).execute()
                    continue

                logger.info("'%s': actual=%.2f € | objetivo=%.2f € | anterior=%s", name, current_price, target_price, previous_price)
                supabase.table("price_radar").update(
                    {
                        "last_price": current_price,
                        "last_checked_at": now_iso,
                    }
                ).eq("id", item_id).execute()

                should_notify = (
                    current_price <= target_price
                    and (previous_price is None or previous_price > target_price or current_price < previous_price)
                )
                if should_notify:
                    savings = max(0.0, target_price - current_price)
                    body = f"{name} está a {current_price:.2f} € (objetivo {target_price:.2f} €, -{savings:.2f} €)."
                    send_push_notification(
                        title="🏷️ ¡Chollo detectado!",
                        body=body,
                        url="./?tab=prices",
                        tag=f"price-{item_id}",
                        data={"product_id": item_id, "price": current_price, "product_url": url},
                    )
                    notified_count += 1
            except Exception as exc:
                logger.error("Fallo comprobando '%s': %s", name, exc)

    logger.info("Radar de precios finalizado. Notificaciones disparadas: %d", notified_count)
    return 0


if __name__ == "__main__":
    raise SystemExit(check_prices())
