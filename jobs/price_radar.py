from __future__ import annotations

import argparse
import hashlib
import html
import json
import logging
import re
import statistics
import unicodedata
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
import xml.etree.ElementTree as ET
from typing import Any
from urllib.parse import quote, quote_plus, urlencode, urlparse, urlunparse, parse_qs

import httpx

from jobs.db import get_supabase, http_request_with_retry
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.price_radar")

BROWSER_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

DEFAULT_HEADERS = {
    "User-Agent": BROWSER_UA,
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
    r"!\[Image \d+:\s*([^\]]+)\]\((https://cdn\.idealo\.com/folder/Product/\d+/\d+/(\d+)/[^)]+/([^/)]+)\.jpg)\)((?:(?!\!\[Image)[\s\S]){0,350}?desde\s+([\d.,]+)\s*€)",
    re.IGNORECASE,
)
KELKOO_RE = re.compile(
    r"\[!\[Image \d+:\s*([^\]]+)\]\(([^)]+)\)\s+([\s\S]{0,420}?)\]\((https?://[^)]+)\)",
    re.IGNORECASE,
)
VUE3_DATA_RE = re.compile(r"data-vue3='([^']+)'")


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
        headers = {**DEFAULT_HEADERS, "X-No-Cache": "true"}
        with httpx.Client(headers=headers, follow_redirects=True, timeout=httpx.Timeout(timeout_sec, connect=6.0)) as client:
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
            "temperature": 0,
            "next_best_price": None,
            "voucher_code": None,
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
            "temperature": 0,
            "next_best_price": None,
            "voucher_code": None,
            "image_url": image_url,
            "published_at": now_iso,
        })
    return offers


def build_chollometro_queries(query: str) -> list[str]:
    clean = re.sub(r"[\"'´`]+", " ", query or "").strip()
    clean = re.sub(r"\s+", " ", clean)
    if not clean:
        return []
    variants = [clean]
    low = strip_accents_lower(clean)
    if re.search(r"\b(television|televisor|tele)\b", low):
        tv_var = re.sub(r"\b(televisi[oó]n|televisor|tele)\b", "TV", clean, flags=re.I)
        tv_var = re.sub(r"\s+", " ", tv_var).strip()
        if tv_var and tv_var.lower() != clean.lower():
            variants.append(tv_var)
    if re.search(r"\bpulgadas\b", low):
        no_inches = re.sub(r"\bpulgadas\b", "", variants[-1], flags=re.I)
        no_inches = re.sub(r"\s+", " ", no_inches).strip()
        if no_inches and all(v.lower() != no_inches.lower() for v in variants):
            variants.append(no_inches)
    return variants[:2]


def adjust_multi_size_price(title: str, base_price: float, query: str) -> float | None:
    num_tokens = [t for t in tokenize_clean(query) if t.isdigit()]
    if not num_tokens:
        return base_price
    for num in num_tokens:
        m = re.search(rf"\b{re.escape(num)}[\"”'*]?\s*(?:a|por|:)\s*(\d[\d.,]*)\s*€", title, re.I)
        if m:
            exact = parse_price_number(m.group(1))
            if exact is not None:
                return exact
    return base_price


def _clean_chollo_link(raw_link: str) -> str:
    try:
        parsed = urlparse(raw_link)
        qs = parse_qs(parsed.query, keep_blank_values=False)
        for k in ("utm_source", "utm_medium", "utm_campaign", "utm_content"):
            qs.pop(k, None)
        clean_q = urlencode(qs, doseq=True)
        return urlunparse((parsed.scheme, parsed.netloc, parsed.path, parsed.params, clean_q, ""))
    except Exception:
        return raw_link.split("?")[0]


def fetch_chollometro_rss(feed_type: str = "new", timeout_sec: float = 10.0) -> list[dict[str, Any]]:
    offers: list[dict[str, Any]] = []
    now_iso = datetime.now(timezone.utc).isoformat()
    try:
        headers = {**DEFAULT_HEADERS, "Cache-Control": "no-cache"}
        with httpx.Client(headers=headers, follow_redirects=True, timeout=httpx.Timeout(timeout_sec, connect=5.0)) as client:
            resp = http_request_with_retry(
                client,
                "GET",
                f"https://www.chollometro.com/rss/{feed_type}",
                retries=2,
            )
            if resp.status_code != 200:
                return []
            root = ET.fromstring(resp.text)
            for item in root.findall(".//item"):
                raw_title = html.unescape((item.findtext("title") or "").strip())
                raw_link = (item.findtext("link") or "").strip()
                if not raw_title or not raw_link:
                    continue
                temp = 0
                title = raw_title
                tm = re.match(r"^(\d+)°\s*-\s*(.+)$", raw_title)
                if tm:
                    temp = int(tm.group(1))
                    title = tm.group(2).strip()

                store = "Chollómetro"
                price: float | None = None
                merch = item.find("{http://www.pepper.com/rss}merchant")
                if merch is not None:
                    store = (merch.attrib.get("name") or "Chollómetro").strip()
                    price = parse_price_number(merch.attrib.get("price"))
                if price is None:
                    pm = re.search(r"(\d[\d.,]*)\s*€", title)
                    if pm:
                        price = parse_price_number(pm.group(1))
                if price is None or price <= 0:
                    continue

                img_el = item.find("{http://search.yahoo.com/mrss/}content") or item.find("{http://search.yahoo.com/mrss/}thumbnail")
                image_url = img_el.attrib.get("url") if img_el is not None else None

                pub_raw = (item.findtext("pubDate") or "").strip()
                pub_iso = now_iso
                if pub_raw:
                    try:
                        pub_iso = parsedate_to_datetime(pub_raw).astimezone(timezone.utc).isoformat()
                    except Exception:
                        pass

                link = _clean_chollo_link(raw_link)
                id_m = re.search(r"-(\d+)(?:$|\?)", link)
                guid = f"chollo_{id_m.group(1)}" if id_m else stable_deal_guid("chollorss", link, title, price)
                offers.append({
                    "guid": guid,
                    "title": title,
                    "link": link,
                    "price": price,
                    "price_text": format_euro_price(price),
                    "next_best_price": None,
                    "voucher_code": None,
                    "store": store,
                    "source_site": "Chollómetro",
                    "temperature": temp,
                    "image_url": image_url,
                    "published_at": pub_iso,
                })
    except Exception as exc:
        logger.debug("Chollómetro RSS (%s) fallo: %s", feed_type, exc)
    return offers


def fetch_chollometro_offers(query: str, timeout_sec: float = 10.0) -> list[dict[str, Any]]:
    variants = build_chollometro_queries(query)
    if not variants:
        return []
    offers: list[dict[str, Any]] = []
    seen_ids: set[str] = set()
    now_dt = datetime.now(timezone.utc)
    max_age = timedelta(days=35)

    try:
        headers = {**DEFAULT_HEADERS, "Cache-Control": "no-cache"}
        with httpx.Client(headers=headers, follow_redirects=True, timeout=httpx.Timeout(timeout_sec, connect=5.0)) as client:
            for variant in variants:
                try:
                    resp = http_request_with_retry(
                        client,
                        "GET",
                        f"https://www.chollometro.com/search?q={quote(variant)}&sortBy=new&hide_expired=true",
                        retries=2,
                    )
                    if resp.status_code != 200:
                        continue
                    for m in VUE3_DATA_RE.finditer(resp.text):
                        try:
                            obj = json.loads(html.unescape(m.group(1)))
                        except Exception:
                            continue
                        if obj.get("name") != "ThreadMainListItemNormalizer":
                            continue
                        t = (obj.get("props") or {}).get("thread") or {}
                        if not isinstance(t, dict) or t.get("isExpired") or t.get("isGone"):
                            continue
                        tid = str(t.get("threadId") or "")
                        if not tid or tid in seen_ids:
                            continue
                        pub_dt = now_dt
                        if t.get("publishedAt"):
                            try:
                                pub_dt = datetime.fromtimestamp(float(t["publishedAt"]), tz=timezone.utc)
                            except Exception:
                                pass
                        if now_dt - pub_dt > max_age:
                            continue
                        raw_price = t.get("price")
                        if raw_price is None:
                            continue
                        try:
                            base_price = round(float(raw_price), 2)
                        except (TypeError, ValueError):
                            continue
                        if base_price <= 0:
                            continue
                        title = str(t.get("title") or "").strip()
                        if not title:
                            continue
                        adj_price = adjust_multi_size_price(title, base_price, query)
                        if adj_price is None:
                            continue
                        seen_ids.add(tid)

                        slug = str(t.get("titleSlug") or "").strip()
                        link = f"https://www.chollometro.com/ofertas/{slug}-{tid}" if slug else f"https://www.chollometro.com/ofertas/{tid}"
                        merchant = str(((t.get("merchant") or {}).get("merchantName")) or "Chollómetro").strip()
                        img_obj = t.get("mainImage") if isinstance(t.get("mainImage"), dict) else {}
                        image_url = None
                        if img_obj.get("path") and img_obj.get("name") and img_obj.get("ext"):
                            image_url = (
                                f"https://static.chollometro.com/{img_obj['path']}/{img_obj['name']}"
                                f"/re/300x300/qt/60/{img_obj['name']}.{img_obj['ext']}"
                            )
                        next_best = None
                        if t.get("nextBestPrice") is not None:
                            try:
                                nb = round(float(t["nextBestPrice"]), 2)
                                if nb > adj_price:
                                    next_best = nb
                            except (TypeError, ValueError):
                                pass
                        temp = 0
                        if t.get("temperature") is not None:
                            try:
                                temp = max(0, int(round(float(t["temperature"]))))
                            except (TypeError, ValueError):
                                temp = 0
                        voucher = str(t.get("voucherCode") or "").strip() or None

                        offers.append({
                            "guid": f"chollo_{tid}",
                            "title": title,
                            "link": link,
                            "price": adj_price,
                            "price_text": format_euro_price(adj_price),
                            "next_best_price": next_best,
                            "voucher_code": voucher,
                            "store": merchant,
                            "source_site": "Chollómetro",
                            "temperature": temp,
                            "image_url": image_url,
                            "published_at": pub_dt.isoformat(),
                        })
                except Exception as exc:
                    logger.debug("Chollómetro fallo para '%s': %s", variant, exc)
    except Exception as exc:
        logger.debug("Error cliente Chollómetro: %s", exc)

    return offers


def filter_and_rank_offers(raw_offers: list[dict[str, Any]], query: str) -> list[dict[str, Any]]:
    q_norm = strip_accents_lower(query)
    q_tokens = [t for t in tokenize_clean(query) if t not in QUERY_STOPWORDS]
    numeric_tokens = [t for t in q_tokens if t.isdigit()]
    word_tokens = [t for t in q_tokens if not t.isdigit()]
    wants_accessory = any(kw in q_norm for kw in DEAL_ACCESSORY_KEYWORDS)
    now_dt = datetime.now(timezone.utc)
    max_age = timedelta(days=35)

    scored_by_key: dict[str, tuple[int, dict[str, Any]]] = {}

    for offer in raw_offers:
        price = offer.get("price")
        if not price or price <= 0:
            continue
        pub_dt = None
        if offer.get("published_at"):
            try:
                pub_dt = datetime.fromisoformat(str(offer["published_at"]).replace("Z", "+00:00"))
                if now_dt - pub_dt > max_age:
                    continue
            except Exception:
                pub_dt = None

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

        score = word_hits * 30 + syn_hits * 15 + len(numeric_tokens) * 25
        if q_norm in t_norm:
            score += 40
        if offer.get("source_site") == "Chollómetro":
            score += 30
        if int(offer.get("temperature") or 0) >= 100:
            score += 15
        if offer.get("next_best_price") and float(offer["next_best_price"]) > float(price):
            pct = round(((float(offer["next_best_price"]) - float(price)) / float(offer["next_best_price"])) * 100)
            score += min(25, 10 + pct // 2)
        if pub_dt is not None and offer.get("source_site") == "Chollómetro":
            age_hrs = max(0.0, (now_dt - pub_dt).total_seconds() / 3600.0)
            if age_hrs <= 24:
                score += 45
            elif age_hrs <= 72:
                score += 30
            elif age_hrs <= 168:
                score += 15
            elif age_hrs > 504:
                score -= 20

        title_key = "_".join(tokenize_clean(offer["title"])[:5])
        store_key = strip_accents_lower(str(offer.get("store") or "")).split(".")[0]
        dedup_key = f"{title_key}|{store_key}|{round(float(price))}"
        prev = scored_by_key.get(dedup_key)
        if prev is None or (offer.get("source_site") == "Chollómetro" and prev[1].get("source_site") != "Chollómetro") or score > prev[0]:
            scored_by_key[dedup_key] = (score, offer)

    scored = list(scored_by_key.values())
    if len(scored) >= 3:
        median_price = statistics.median(float(o["price"]) for _, o in scored)
        if median_price >= 150:
            floor = median_price * 0.22
            scored = [(sc, o) for sc, o in scored if float(o["price"]) >= floor]

    scored.sort(key=lambda pair: (-pair[0], -(datetime.fromisoformat(str(pair[1]["published_at"]).replace("Z", "+00:00")).timestamp() if pair[1].get("published_at") else 0), float(pair[1]["price"])))
    return [o for _, o in scored[:12]]


def fetch_offers_across_webs(query: str) -> tuple[list[dict[str, Any]], list[str]]:
    clean_q = re.sub(r"[\"'´`]+", " ", query or "").strip()
    clean_q = re.sub(r"\s+", " ", clean_q)
    q_enc = quote(clean_q)
    q_plus = quote_plus(clean_q)

    raw: list[dict[str, Any]] = []
    sources_ok: list[str] = []
    with ThreadPoolExecutor(max_workers=5) as pool:
        fut_chollo = pool.submit(fetch_chollometro_offers, query)
        fut_rss_new = pool.submit(fetch_chollometro_rss, "new")
        fut_rss_hot = pool.submit(fetch_chollometro_rss, "hot")
        fut_idealo = pool.submit(fetch_jina_markdown, f"https://www.idealo.es/resultados.html?q={q_enc}")
        fut_kelkoo = pool.submit(fetch_jina_markdown, f"https://www.kelkoo.es/ss-{q_plus}.html")

        ch_offers = fut_chollo.result()
        seen_guids = {o["guid"] for o in ch_offers}
        rss_extra = []
        for o in fut_rss_new.result() + fut_rss_hot.result():
            if o["guid"] not in seen_guids:
                seen_guids.add(o["guid"])
                rss_extra.append(o)

        if ch_offers or rss_extra:
            sources_ok.append("chollometro")
            raw.extend(ch_offers)
            raw.extend(rss_extra)

        idealo_md = fut_idealo.result()
        if idealo_md:
            sources_ok.append("idealo")
            raw.extend(parse_idealo_markdown(idealo_md))

        kelkoo_md = fut_kelkoo.result()
        if kelkoo_md:
            sources_ok.append("kelkoo")
            raw.extend(parse_kelkoo_markdown(kelkoo_md))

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


def check_prices(dry_run: bool = False, no_push: bool = False) -> int:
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
                supabase.table("deal_findings").delete().eq("radar_id", watch["id"]).execute()
                supabase.table("price_radar").update({"last_checked_at": now_iso}).eq("id", watch["id"]).execute()
            continue

        prev_guids: set[str] = set()
        if not dry_run:
            try:
                prev_rows = supabase.table("deal_findings").select("external_guid").eq("radar_id", watch["id"]).execute().data or []
                prev_guids = {str(r["external_guid"]) for r in prev_rows if r.get("external_guid")}
            except Exception:
                pass

        best_offer = min(top_offers, key=lambda o: float(o["price"]))
        best_price = float(best_offer["price"])
        prev_price = watch["last_price"]
        max_price = watch["max_price"]

        records = []
        for offer in top_offers:
            meets_target = bool(max_price is not None and float(offer["price"]) <= max_price)
            is_chollo = offer.get("source_site") == "Chollómetro"
            real_temp = max(0, int(offer.get("temperature") or 0)) if is_chollo else 0
            is_hot = bool(meets_target or real_temp >= 150)
            ext_guid = f"{watch['id']}:{offer['guid']}"
            is_new = bool(prev_guids and ext_guid not in prev_guids)

            if is_chollo:
                v_parts: list[str] = []
                if is_new:
                    v_parts.append("✨ Nuevo")
                if meets_target:
                    v_parts.append(f"🎯 Bajo tu tope ({int(max_price)} €)")
                if real_temp > 0:
                    v_parts.append(f"🔥 {real_temp}°")
                nb = offer.get("next_best_price")
                if nb and float(nb) > float(offer["price"]):
                    pct = round(((float(nb) - float(offer["price"])) / float(nb)) * 100)
                    v_parts.append(f"Antes {format_euro_price(float(nb))} (-{pct}%)")
                if offer.get("store"):
                    v_parts.append(str(offer["store"]))
                if offer.get("voucher_code"):
                    v_parts.append(f"Cupón: {offer['voucher_code']}")
                verdict = " · ".join(v_parts)
            else:
                base_v = (
                    f"🎯 Bajo tu tope ({int(max_price)} €) en {offer['store']}"
                    if meets_target
                    else f"Disponible en {offer['store']}"
                )
                verdict = f"✨ Nuevo · {base_v}" if is_new else base_v

            records.append({
                "radar_id": watch["id"],
                "external_guid": ext_guid,
                "title": offer["title"],
                "price": offer["price"],
                "price_text": offer["price_text"],
                "store": offer["store"],
                "category": "producto",
                "temperature": real_temp,
                "url": offer["link"],
                "image_url": offer["image_url"],
                "ai_verdict": verdict,
                "is_hot": is_hot,
                "published_at": offer["published_at"],
                "found_at": now_iso,
            })

        if dry_run:
            logger.info(
                "[DRY-RUN] '%s' -> mejor precio: %s en %s (%s) | %s",
                watch["query"],
                best_offer["price_text"],
                best_offer["store"],
                best_offer["title"][:65],
                records[0]["ai_verdict"] if records else "",
            )
            for idx_r, rec in enumerate(records[:5], 1):
                logger.info("   #%d %s | %s | %s", idx_r, rec["price_text"], rec["ai_verdict"], rec["title"][:65])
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
    if notified_alerts and not dry_run and not no_push:
        for watch, best in notified_alerts[:3]:
            send_push_notification(
                title=f"🏷️ {watch['query'][:28]} · {best['price_text']}",
                body=f"{best['store']} · {best['title'][:70]}",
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
    parser.add_argument("--no-push", action="store_true", help="Actualiza BD pero omite notificaciones Push.")
    args = parser.parse_args()
    raise SystemExit(check_prices(dry_run=args.dry_run, no_push=args.no_push))
