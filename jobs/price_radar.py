from __future__ import annotations

import json
import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from jobs.db import call_gemini_json, get_supabase, http_request_with_retry
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.price_radar")

DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; GemeloDigital/2.0)",
    "Accept": "application/rss+xml, application/xml, text/xml;q=0.9",
}

CATEGORY_SLUGS: dict[str, str] = {
    "electronica": "electronica",
    "tecnologia": "electronica",
    "informatica": "electronica",
    "telefonia": "telefonia",
    "moviles": "telefonia",
    "videojuegos": "videojuegos",
    "gaming": "videojuegos",
    "moda": "moda-y-accesorios",
    "deportes": "moda-y-accesorios",
    "zapatillas": "moda-y-accesorios",
    "viajes": "viajes-y-ocio",
    "ocio": "viajes-y-ocio",
    "hogar": "jardin-y-bricolaje",
    "jardin": "jardin-y-bricolaje",
    "bricolaje": "jardin-y-bricolaje",
}

TEMP_TITLE_RE = re.compile(r"^(-?\d+)\s*°\s*-\s*(.+)$")
PRICE_NUM_RE = re.compile(r"(\d[\d.,]*)")


def parse_price_number(raw: str | None) -> float | None:
    if not raw:
        return None
    m = PRICE_NUM_RE.search(raw.replace("\xa0", " "))
    if not m:
        return None
    token = m.group(1)
    if "," in token and "." in token:
        token = token.replace(".", "").replace(",", ".") if token.rfind(",") > token.rfind(".") else token.replace(",", "")
    elif "," in token:
        token = token.replace(",", ".")
    try:
        val = float(token)
        return round(val, 2) if 0 < val < 500_000 else None
    except ValueError:
        return None


def parse_chollometro_rss(xml_text: str) -> list[dict[str, Any]]:
    deals: list[dict[str, Any]] = []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as exc:
        logger.warning("XML inválido en feed Chollómetro: %s", exc)
        return []

    for item in root.findall(".//item"):
        raw_title = (item.findtext("title") or "").strip()
        link = (item.findtext("link") or "").strip()
        guid = (item.findtext("guid") or link).strip()
        if not raw_title or not link:
            continue

        temp = 0
        title = raw_title
        m = TEMP_TITLE_RE.match(raw_title)
        if m:
            temp = int(m.group(1))
            title = m.group(2).strip()

        store: str | None = None
        price_text: str | None = None
        image_url: str | None = None
        for child in item:
            local_tag = child.tag.split("}")[-1].lower()
            if local_tag == "merchant":
                store = (child.attrib.get("name") or "").strip() or None
                price_text = (child.attrib.get("price") or "").strip() or None
            elif local_tag == "thumbnail" and not image_url:
                image_url = (child.attrib.get("url") or "").strip() or None

        pub_iso: str | None = None
        pub_raw = (item.findtext("pubDate") or "").strip()
        if pub_raw:
            try:
                pub_iso = parsedate_to_datetime(pub_raw).astimezone(timezone.utc).isoformat()
            except Exception:
                pass

        deals.append(
            {
                "guid": guid,
                "title": title,
                "link": link,
                "price": parse_price_number(price_text),
                "price_text": price_text,
                "store": store,
                "category": (item.findtext("category") or "").strip() or None,
                "temperature": temp,
                "image_url": image_url,
                "published_at": pub_iso,
            }
        )
    return deals


def parse_watch_item(row: dict[str, Any]) -> dict[str, Any]:
    category = str(row.get("category") or "todas").strip().lower() or "todas"
    min_temp = int(row.get("min_temp") or 100)
    store_raw = str(row.get("store") or "")
    if store_raw.startswith("chollometro:"):
        parts = store_raw.replace("chollometro:", "", 1).split("|")
        if parts[0] and category == "todas":
            category = parts[0].strip().lower()
        if len(parts) > 1 and not row.get("min_temp"):
            try:
                min_temp = int(parts[1])
            except ValueError:
                pass

    raw_target = row.get("target_price")
    max_price = float(raw_target) if raw_target is not None and 0 < float(raw_target) < 90_000 else None
    return {
        "id": row["id"],
        "query": str(row["product_name"]).strip(),
        "category": category,
        "max_price": max_price,
        "min_temp": min_temp,
    }


def check_prices() -> int:
    supabase = get_supabase()
    items = supabase.table("price_radar").select("*").eq("active", True).execute().data or []
    if not items:
        logger.info("No hay productos o categorías activas en price_radar.")
        return 0

    watches = [parse_watch_item(r) for r in items if r.get("product_name")]
    feed_urls = {
        "https://www.chollometro.com/rss/populares",
        "https://www.chollometro.com/rss/nuevos",
    }
    for w in watches:
        slug = CATEGORY_SLUGS.get(w["category"])
        if slug:
            feed_urls.add(f"https://www.chollometro.com/rss/categorias/{slug}")

    dedup: dict[str, dict[str, Any]] = {}
    with httpx.Client(headers=DEFAULT_HEADERS, follow_redirects=True, timeout=httpx.Timeout(18.0, connect=8.0)) as client:
        for url in sorted(feed_urls):
            try:
                resp = http_request_with_retry(client, "GET", url, retries=2)
                if resp.status_code != 200:
                    continue
                for deal in parse_chollometro_rss(resp.text):
                    prev = dedup.get(deal["guid"])
                    if not prev or deal["temperature"] > prev["temperature"]:
                        dedup[deal["guid"]] = deal
            except Exception as exc:
                logger.warning("Error leyendo feed %s: %s", url, exc)

        raw_deals = sorted(dedup.values(), key=lambda d: d["temperature"], reverse=True)
        logger.info("Ofertas únicas leídas de Chollómetro: %d", len(raw_deals))
        if not raw_deals:
            return 0

        existing_guids: set[str] = set()
        deal_findings_available = True
        try:
            existing_rows = supabase.table("deal_findings").select("external_guid").order("found_at", desc=True).limit(250).execute().data or []
            existing_guids = {str(r["external_guid"]) for r in existing_rows if r.get("external_guid")}
        except Exception:
            deal_findings_available = False

        tokens: set[str] = set()
        for w in watches:
            for tok in re.split(r"\s+", w["query"].lower()):
                if len(tok) >= 3:
                    tokens.add(tok)

        chosen_indices: list[int] = []
        seen_idx: set[int] = set()
        if tokens:
            for idx, d in enumerate(raw_deals):
                hay = f"{d['title']} {d.get('category') or ''} {d.get('store') or ''}".lower()
                if any(tok in hay for tok in tokens):
                    chosen_indices.append(idx)
                    seen_idx.add(idx)
        for idx in range(len(raw_deals)):
            if len(chosen_indices) >= 95:
                break
            if idx not in seen_idx:
                chosen_indices.append(idx)
                seen_idx.add(idx)

        compact_pool = [
            {
                "idx": idx,
                "title": raw_deals[idx]["title"],
                "price": raw_deals[idx]["price_text"] or (f"{raw_deals[idx]['price']}€" if raw_deals[idx]["price"] else None),
                "price_num": raw_deals[idx]["price"],
                "store": raw_deals[idx]["store"],
                "category": raw_deals[idx]["category"],
                "temp": raw_deals[idx]["temperature"],
            }
            for idx in chosen_indices[:95]
        ]

        schema = {
            "type": "OBJECT",
            "properties": {
                "matches": {
                    "type": "ARRAY",
                    "items": {
                        "type": "OBJECT",
                        "properties": {
                            "idx": {"type": "NUMBER"},
                            "watch_id": {"type": "STRING"},
                            "is_hot": {"type": "BOOLEAN"},
                            "ai_verdict": {"type": "STRING"},
                        },
                        "required": ["idx", "watch_id", "is_hot", "ai_verdict"],
                    },
                }
            },
            "required": ["matches"],
        }

        ai_out = call_gemini_json(
            client,
            system_prompt=(
                "Eres un analista de Chollómetro España. Empareja productos/categorías vigilados con las ofertas reales del feed RSS. "
                "Solo incluye coincidencias claras y reales que cumplan max_price (si se indica) y min_temp. "
                "En ai_verdict da un veredicto de 1 frase estilo Chollómetro."
            ),
            user_payload=json.dumps({"watches": watches, "deals": compact_pool}, ensure_ascii=False),
            response_schema=schema,
            temperature=0.15,
        )

    now_iso = datetime.now(timezone.utc).isoformat()
    notified = 0
    watch_map = {w["id"]: w for w in watches}

    for match in ai_out.get("matches", []):
        idx = int(match.get("idx", -1))
        if idx < 0 or idx >= len(raw_deals):
            continue
        deal = raw_deals[idx]
        watch = watch_map.get(match.get("watch_id")) or watches[0]

        if watch["max_price"] and deal["price"] and deal["price"] > watch["max_price"]:
            continue
        if deal["temperature"] < watch["min_temp"]:
            continue

        is_new = deal["guid"] not in existing_guids
        record = {
            "radar_id": watch["id"],
            "external_guid": deal["guid"],
            "title": deal["title"],
            "price": deal["price"],
            "price_text": deal["price_text"],
            "store": deal["store"],
            "category": deal["category"],
            "temperature": deal["temperature"],
            "url": deal["link"],
            "image_url": deal["image_url"],
            "ai_verdict": match.get("ai_verdict"),
            "is_hot": bool(match.get("is_hot") or deal["temperature"] >= 150),
            "published_at": deal["published_at"],
            "found_at": now_iso,
        }

        if deal_findings_available:
            try:
                supabase.table("deal_findings").upsert(record, on_conflict="external_guid").execute()
            except Exception as exc:
                logger.debug("No se pudo guardar en deal_findings: %s", exc)

        if deal["price"]:
            supabase.table("price_radar").update({"last_price": deal["price"], "last_checked_at": now_iso}).eq("id", watch["id"]).execute()

        if is_new:
            price_label = deal["price_text"] or (f"{deal['price']:.2f}€" if deal["price"] else "Ver oferta")
            store_label = f" · {deal['store']}" if deal["store"] else ""
            verdict = match.get("ai_verdict") or ""
            send_push_notification(
                title=f"🔥 Chollo {deal['temperature']}° ({watch['query']})",
                body=f"{deal['title']} — {price_label}{store_label}. {verdict}"[:220],
                url="./?tab=prices",
                tag=f"deal-{watch['id']}",
                data={"url": deal["link"], "temperature": deal["temperature"]},
            )
            notified += 1

    for w in watches:
        supabase.table("price_radar").update({"last_checked_at": now_iso}).eq("id", w["id"]).execute()

    logger.info("Radar Chollómetro completado. Notificaciones enviadas: %d", notified)
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    raise SystemExit(check_prices())
