from __future__ import annotations

import argparse
import hashlib
import logging
import re
import statistics
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
from typing import Any
from urllib.parse import quote, quote_plus

import httpx

from jobs.db import get_supabase, http_request_with_retry
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.price_radar")

DEFAULT_HEADERS = {
    "User-Agent": "Mozilla/5.0 GemeloDigital/6.2",
    "Accept-Language": "es-ES,es;q=0.9",
}

DEAL_ACCESSORY_KEYWORDS = (
    "soporte",
    "patas",
    "peana",
    "mando",
    "funda",
    "protector",
    "cristal templado",
    "correa",
    "cable",
    "adaptador",
    "cargador",
    "carcasa",
    "brazo",
    "tornillos",
    "repuesto",
    "recambio",
    "vinilo",
    "estuche",
    "pie television",
    "base de escritorio",
    "control remoto",
    "speaker",
    "altavoz de repuesto",
    "bolsa",
    "mochila",
)

QUERY_STOPWORDS = {
    "de", "la", "el", "los", "las", "para", "con", "sin", "en", "por", "un", "una",
    "pulgadas", "cm", "mm", "inch", "smart", "del", "al", "y", "o",
}

SYNONYMS: dict[str, tuple[str, ...]] = {
    "television": ("tv", "televisor", "oled", "qled", "qned", "miniled", "led", "uhd", "4k"),
    "tv": ("television", "televisor", "oled", "qled", "qned", "miniled", "led"),
    "tele": ("television", "tv", "televisor", "oled", "qled", "qned"),
    "zapatillas": ("running", "nike", "asics", "adidas", "hoka", "brooks", "saucony", "pegasus", "novablast", "nimbus"),
    "running": ("zapatillas", "garmin", "coros", "polar", "correr"),
    "movil": ("smartphone", "iphone", "samsung", "galaxy", "xiaomi", "pixel", "realme", "poco"),
    "telefono": ("movil", "smartphone", "iphone", "samsung", "xiaomi"),
    "portatil": ("laptop", "macbook", "notebook", "lenovo", "hp", "asus", "acer", "msi"),
    "auriculares": ("cascos", "airpods", "earbuds", "sony", "bose", "jbl"),
    "reloj": ("garmin", "smartwatch", "apple", "amazfit", "polar", "coros", "forerunner"),
    "garmin": ("forerunner", "fenix", "epix", "instinct", "reloj"),
    "consola": ("ps5", "playstation", "switch", "nintendo", "xbox", "steam"),
    "freidora": ("airfryer", "cosori", "cecotec", "ninja"),
    "robot": ("aspirador", "roborock", "dreame", "roomba", "ecovacs"),
}

IDEALO_RE = re.compile(
    r"!\[Image \d+:\s*([^\]]+)\]\((https://cdn\.idealo\.com/folder/Product/\d+/\d+/(\d+)/[^)]+/([^/)]+)\.jpg)\)([\s\S]{0,450}?desde\s+([\d.,]+)\s*€)",
    re.IGNORECASE,
)
KELKOO_RE = re.compile(
    r"\[!\[Image \d+:\s*([^\]]+)\]\(([^)]+)\)\s+([\s\S]{0,420}?)\]\((https?://[^)]+)\)",
    re.IGNORECASE,
)
MEDIAMARKT_RE = re.compile(
    r"###\s*\[([^\]]+)\]\((https://www\.mediamarkt\.es/es/product/[^)]+\.html)\)([\s\S]{0,1800}?IVA incl\.)",
    re.IGNORECASE,
)


def strip_accents_lower(text: str) -> str:
    norm = unicodedata.normalize("NFD", text or "")
    return "".join(ch for ch in norm if unicodedata.category(ch) != "Mn").lower()


def tokenize_clean(text: str) -> list[str]:
    clean = strip_accents_lower(text)
    return [t for t in re.findall(r"[a-z0-9]+", clean) if len(t) >= 2]


def parse_price_number(raw: str | None) -> float | None:
    if not raw:
        return None
    m = re.search(r"(\d[\d.,]*)", str(raw).replace("\xa0", " "))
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


def format_euro_price(price: float | None) -> str | None:
    if price is None:
        return None
    return f"{int(price)} €" if price == int(price) else f"{price:.2f} €"


def stable_deal_guid(source_site: str, url: str, title: str, price: float | None) -> str:
    base = f"{source_site}|{url.split('?')[0]}|{strip_accents_lower(title)[:60]}|{price or ''}"
    digest = hashlib.sha1(base.encode("utf-8")).hexdigest()[:12]
    src_slug = re.sub(r"[^a-z0-9]", "", source_site.lower())[:14] or "web"
    return f"web_{src_slug}_{digest}"


def fetch_jina_markdown(target_url: str, timeout_sec: float = 14.0) -> str:
    url = f"https://r.jina.ai/{target_url}"
    try:
        with httpx.Client(headers=DEFAULT_HEADERS, follow_redirects=True, timeout=httpx.Timeout(timeout_sec, connect=6.0)) as client:
            resp = http_request_with_retry(client, "GET", url, retries=2)
            if resp.status_code != 200:
                return ""
            return resp.text
    except Exception as exc:
        logger.debug("Jina fallo para %s: %s", target_url, exc)
        return ""


def parse_idealo_markdown(md: str) -> list[dict[str, Any]]:
    if not md:
        return []
    offers: list[dict[str, Any]] = []
    now_iso = datetime.now(timezone.utc).isoformat()
    for m in IDEALO_RE.finditer(md):
        title = m.group(1).strip()
        image_url = m.group(2).strip()
        prod_id = m.group(3)
        slug = m.group(4)
        snippet = m.group(5)
        price = parse_price_number(m.group(6))
        if not title or price is None:
            continue
        offers_m = re.search(r"(\d+)\s+ofertas", snippet, re.I)
        store_label = f"Idealo ({offers_m.group(1)} tiendas)" if offers_m else "Idealo España"
        link = f"https://www.idealo.es/precios/{prod_id}/{slug}.html"
        offers.append({
            "guid": stable_deal_guid("idealo", link, title, price),
            "title": title,
            "link": link,
            "price": price,
            "price_text": format_euro_price(price),
            "store": store_label,
            "source_site": store_label,
            "image_url": image_url,
            "published_at": now_iso,
        })
    return offers


def parse_kelkoo_markdown(md: str) -> list[dict[str, Any]]:
    if not md:
        return []
    offers: list[dict[str, Any]] = []
    now_iso = datetime.now(timezone.utc).isoformat()
    for m in KELKOO_RE.finditer(md):
        title = m.group(1).strip()
        image_url = m.group(2).strip()
        body = m.group(3)
        link = m.group(4).strip()
        store_m = re.search(r"Vendido por \*\*([^*]+)\*\*", body, re.I)
        price_m = re.search(r"(\d[\d.,]*)\s*€", body)
        if not title or not store_m or not price_m:
            continue
        store = store_m.group(1).strip()
        price = parse_price_number(price_m.group(1))
        if price is None:
            continue
        offers.append({
            "guid": stable_deal_guid(store, link, title, price),
            "title": title,
            "link": link,
            "price": price,
            "price_text": format_euro_price(price),
            "store": store,
            "source_site": store,
            "image_url": image_url,
            "published_at": now_iso,
        })
    return offers


def parse_mediamarkt_markdown(md: str) -> list[dict[str, Any]]:
    if not md:
        return []
    offers: list[dict[str, Any]] = []
    now_iso = datetime.now(timezone.utc).isoformat()
    for m in MEDIAMARKT_RE.finditer(md):
        title = m.group(1).strip()
        link = m.group(2).strip()
        block = m.group(3)
        prices = re.findall(r"(\d{1,5}(?:[.,]\d{2})?),?[–-]?\s*€", block)
        if not prices:
            continue
        price = parse_price_number(prices[-1])
        if price is None:
            continue
        img_m = re.search(r"https://assets\.mmsrg\.com/isr/[^\s)\"']+", block, re.I)
        offers.append({
            "guid": stable_deal_guid("mediamarkt", link, title, price),
            "title": title,
            "link": link,
            "price": price,
            "price_text": format_euro_price(price),
            "store": "MediaMarkt",
            "source_site": "MediaMarkt",
            "image_url": img_m.group(0) if img_m else None,
            "published_at": now_iso,
        })
    return offers


def filter_and_rank_offers(raw_offers: list[dict[str, Any]], query: str) -> list[dict[str, Any]]:
    q_norm = strip_accents_lower(query)
    q_tokens = [t for t in tokenize_clean(query) if t not in QUERY_STOPWORDS]
    numeric_tokens = [t for t in q_tokens if t.isdigit()]
    word_tokens = [t for t in q_tokens if not t.isdigit()]
    wants_accessory = any(kw in q_norm for kw in DEAL_ACCESSORY_KEYWORDS)

    scored: list[tuple[int, dict[str, Any]]] = []
    dedup_keys: set[str] = set()

    for offer in raw_offers:
        price = offer.get("price")
        if not price or price <= 0:
            continue
        t_norm = strip_accents_lower(offer["title"])

        if not wants_accessory and any(kw in t_norm for kw in DEAL_ACCESSORY_KEYWORDS):
            continue
        if re.search(r"\b(reacondicionado|seminuevo|usado)\b", t_norm) and not re.search(r"\b(reacondicionado|seminuevo|usado)\b", q_norm):
            continue

        if numeric_tokens and not all(num in t_norm for num in numeric_tokens):
            continue

        title_tokens = set(tokenize_clean(offer["title"]))
        word_hits = 0
        syn_hits = 0
        for wt in word_tokens:
            if wt in title_tokens or (len(wt) >= 4 and wt in t_norm):
                word_hits += 1
            else:
                syns = SYNONYMS.get(wt, ())
                if any(s in title_tokens or s in t_norm for s in syns):
                    syn_hits += 1

        total_matches = word_hits + syn_hits
        min_word_matches = len(word_tokens) if len(word_tokens) <= 1 else max(1, (len(word_tokens) * 3 + 4) // 5)
        if word_tokens and ((word_hits == 0 and syn_hits == 0) or total_matches < min_word_matches):
            continue

        title_key = "_".join(tokenize_clean(offer["title"])[:5])
        store_key = strip_accents_lower(str(offer.get("store") or "")).split(".")[0]
        dedup_key = f"{title_key}|{store_key}|{round(float(price))}"
        if dedup_key in dedup_keys:
            continue
        dedup_keys.add(dedup_key)

        score = word_hits * 30 + syn_hits * 15 + len(numeric_tokens) * 25
        if q_norm in t_norm:
            score += 40
        scored.append((score, offer))

    if len(scored) >= 3:
        median_price = statistics.median(float(o["price"]) for _, o in scored)
        if median_price >= 150:
            floor = median_price * 0.22
            scored = [(sc, o) for sc, o in scored if float(o["price"]) >= floor]

    scored.sort(key=lambda pair: (-pair[0], float(pair[1]["price"])))
    return [o for _, o in scored[:12]]


def fetch_offers_across_webs(query: str) -> tuple[list[dict[str, Any]], list[str]]:
    q_enc = quote(query.strip())
    q_plus = quote_plus(query.strip())
    targets = [
        ("idealo", f"https://www.idealo.es/resultados.html?q={q_enc}", parse_idealo_markdown),
        ("kelkoo", f"https://www.kelkoo.es/ss-{q_plus}.html", parse_kelkoo_markdown),
        ("mediamarkt", f"https://www.mediamarkt.es/es/search.html?query={q_enc}", parse_mediamarkt_markdown),
    ]

    raw: list[dict[str, Any]] = []
    sources_ok: list[str] = []
    with ThreadPoolExecutor(max_workers=3) as pool:
        future_map = {pool.submit(fetch_jina_markdown, url): (name, parser) for name, url, parser in targets}
        for fut in as_completed(future_map):
            name, parser = future_map[fut]
            md = fut.result()
            if md:
                sources_ok.append(name)
                raw.extend(parser(md))

    return filter_and_rank_offers(raw, query), sorted(sources_ok)


def parse_watch_item(row: dict[str, Any]) -> dict[str, Any]:
    raw_target = row.get("target_price")
    max_price = float(raw_target) if raw_target is not None and 0 < float(raw_target) < 90_000 else None
    raw_last = row.get("last_price")
    last_price = float(raw_last) if raw_last is not None and float(raw_last) > 0 else None
    return {
        "id": row["id"],
        "query": str(row["product_name"]).strip(),
        "max_price": max_price,
        "last_price": last_price,
    }


def check_prices(dry_run: bool = False) -> int:
    supabase = get_supabase()
    items = supabase.table("price_radar").select("*").eq("active", True).execute().data or []
    watches = [parse_watch_item(r) for r in items if r.get("product_name")]

    if not dry_run:
        try:
            supabase.table("deal_findings").delete().is_("radar_id", "null").execute()
        except Exception as exc:
            logger.debug("Limpieza deal_findings sin radar_id: %s", exc)

    if not watches:
        logger.info("No hay alertas personalizadas activas en price_radar.")
        return 0

    now_iso = datetime.now(timezone.utc).isoformat()
    notified_alerts: list[tuple[dict[str, Any], dict[str, Any]]] = []

    for watch in watches:
        offers, sources = fetch_offers_across_webs(watch["query"])
        logger.info(
            "Alerta '%s' -> %d ofertas válidas en webs (%s)",
            watch["query"],
            len(offers),
            ", ".join(sources) or "ninguna",
        )
        top_offers = offers[:6]
        if not top_offers:
            if not dry_run:
                supabase.table("price_radar").update({"last_checked_at": now_iso}).eq("id", watch["id"]).execute()
            continue

        best_offer = min(top_offers, key=lambda o: float(o["price"]))
        best_price = float(best_offer["price"])
        prev_price = watch["last_price"]
        max_price = watch["max_price"]

        records = []
        for offer in top_offers:
            meets_target = bool(max_price is not None and float(offer["price"]) <= max_price)
            verdict = (
                f"Por debajo de tu tope ({int(max_price)} €) en {offer['store']}"
                if meets_target
                else f"Disponible en {offer['store']}"
            )
            records.append({
                "radar_id": watch["id"],
                "external_guid": f"{watch['id']}:{offer['guid']}",
                "title": offer["title"],
                "price": offer["price"],
                "price_text": offer["price_text"],
                "store": offer["store"],
                "category": "producto",
                "temperature": 150 if meets_target else 100,
                "url": offer["link"],
                "image_url": offer["image_url"],
                "ai_verdict": verdict,
                "is_hot": meets_target,
                "published_at": offer["published_at"],
                "found_at": now_iso,
            })

        if dry_run:
            logger.info(
                "[DRY-RUN] '%s' -> mejor precio: %s en %s (%s)",
                watch["query"],
                best_offer["price_text"],
                best_offer["store"],
                best_offer["title"][:70],
            )
        else:
            try:
                supabase.table("deal_findings").delete().eq("radar_id", watch["id"]).execute()
                supabase.table("deal_findings").upsert(records, on_conflict="external_guid").execute()
            except Exception as exc:
                logger.warning("Error guardando ofertas para '%s': %s", watch["query"], exc)

            supabase.table("price_radar").update(
                {"last_price": best_price, "last_checked_at": now_iso}
            ).eq("id", watch["id"]).execute()

        is_first_scan = prev_price is None
        dropped_5pct = prev_price is not None and best_price <= prev_price * 0.95
        meets_max = max_price is not None and best_price <= max_price and (prev_price is None or prev_price > max_price or dropped_5pct)
        if meets_max or (max_price is None and (is_first_scan or dropped_5pct)):
            notified_alerts.append((watch, best_offer))

    sent_count = 0
    if notified_alerts and not dry_run:
        for watch, best in notified_alerts[:3]:
            send_push_notification(
                title=f"🏷️ Alerta precio · {watch['query'][:32]}",
                body=f"{best['price_text']} en {best['store']} — {best['title'][:120]}",
                url="./?tab=prices",
                tag=f"price-alert-{watch['id']}",
                data={"url": best["link"], "price": best["price"]},
            )
            sent_count += 1

    logger.info("Radar multi-web completado. Alertas analizadas: %d, Push enviadas: %d", len(watches), sent_count)
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description="Radar multi-web de alertas personalizadas de productos.")
    parser.add_argument("--dry-run", action="store_true", help="Busca sin modificar BD ni enviar Web Push.")
    args = parser.parse_args()
    raise SystemExit(check_prices(dry_run=args.dry_run))
