from __future__ import annotations

import argparse
import html
import json
import logging
import re
import unicodedata
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import httpx

from jobs.db import call_gemini_json, get_supabase, http_request_with_retry
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.price_radar")

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9",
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

DEAL_FEEDS: list[dict[str, str]] = [
    {"url": "https://www.chollometro.com/rss/subiendo", "source": "Chollómetro", "category": "todas", "kind": "chollometro"},
    {"url": "https://www.chollometro.com/rss/nuevos", "source": "Chollómetro", "category": "todas", "kind": "chollometro"},
    {"url": "https://www.chollometro.com/rss/categorias/electronica", "source": "Chollómetro", "category": "electronica", "kind": "chollometro"},
    {"url": "https://www.chollometro.com/rss/categorias/telefonia", "source": "Chollómetro", "category": "telefonia", "kind": "chollometro"},
    {"url": "https://www.chollometro.com/rss/categorias/videojuegos", "source": "Chollómetro", "category": "videojuegos", "kind": "chollometro"},
    {"url": "https://www.chollometro.com/rss/categorias/moda-y-accesorios", "source": "Chollómetro", "category": "moda", "kind": "chollometro"},
    {"url": "https://www.chollometro.com/rss/categorias/viajes-y-ocio", "source": "Chollómetro", "category": "viajes", "kind": "chollometro"},
    {"url": "https://www.chollometro.com/rss/categorias/hogar-y-jardin", "source": "Chollómetro", "category": "hogar", "kind": "chollometro"},
    {"url": "https://www.chollometro.com/rss/categorias/jardin-y-bricolaje", "source": "Chollómetro", "category": "hogar", "kind": "chollometro"},
    {"url": "https://www.blogdechollos.com/feed/", "source": "Blogdechollos", "category": "todas", "kind": "editorial"},
    {"url": "https://www.ofertaman.com/feeds/posts/default?alt=rss", "source": "Ofertaman", "category": "electronica", "kind": "editorial"},
    {"url": "https://www.cholloblog.com/feed/", "source": "Cholloblog", "category": "todas", "kind": "editorial"},
    {"url": "https://www.ofertitas.es/feed/", "source": "Ofertitas", "category": "todas", "kind": "editorial"},
    {"url": "https://www.compradiccion.com/feedburner.xml", "source": "Compradicción", "category": "todas", "kind": "editorial"},
    {"url": "https://www.nolodejesescapar.com/feed/", "source": "NoLoDejesEscapar", "category": "todas", "kind": "editorial"},
    {"url": "https://www.chollosdiarios.com/feed/", "source": "ChollosDiarios", "category": "todas", "kind": "editorial"},
    {"url": "https://www.cazachollos.com/feed/", "source": "CazaChollos", "category": "todas", "kind": "editorial"},
    {"url": "https://www.xataka.com/categoria/seleccion/rss2.xml", "source": "Xataka Selección", "category": "electronica", "kind": "editorial"},
    {"url": "https://www.xatakahome.com/categoria/seleccion/rss2.xml", "source": "Xataka Home", "category": "hogar", "kind": "editorial"},
    {"url": "https://www.applesfera.com/categoria/seleccion/rss2.xml", "source": "Applesfera", "category": "telefonia", "kind": "editorial"},
    {"url": "https://www.vidaextra.com/categoria/seleccion/rss2.xml", "source": "VidaExtra", "category": "videojuegos", "kind": "editorial"},
    {"url": "https://www.3djuegos.com/categoria/seleccion/rss2.xml", "source": "3DJuegos", "category": "videojuegos", "kind": "editorial"},
    {"url": "https://www.directoalpaladar.com/categoria/seleccion/rss2.xml", "source": "Directo al Paladar", "category": "hogar", "kind": "editorial"},
]

KNOWN_STORES = (
    "Amazon",
    "MediaMarkt",
    "PcComponentes",
    "El Corte Inglés",
    "Miravia",
    "AliExpress",
    "Decathlon",
    "Carrefour",
    "Fnac",
    "Nike",
    "Adidas",
    "Asics",
    "Lidl",
    "Leroy Merlin",
    "Ikea",
    "Coolmod",
    "Samsung",
    "Apple",
    "Xiaomi",
    "Zara",
    "Zalando",
    "Sprinter",
    "Deporvillage",
    "Tradeinn",
    "Runnerinn",
)

SYNONYMS: dict[str, tuple[str, ...]] = {
    "television": ("tv", "televisor", "smart", "oled", "qled", "miniled", "samsung", "lg", "hisense", "tcl", "philips", "sony", "pulgadas"),
    "tv": ("television", "televisor", "oled", "qled", "miniled", "smart"),
    "tele": ("television", "tv", "televisor", "oled", "qled"),
    "zapatillas": ("running", "nike", "asics", "adidas", "hoka", "brooks", "saucony", "pegasus", "novablast", "nimbus", "kayano"),
    "running": ("zapatillas", "garmin", "coros", "polar", "correr"),
    "movil": ("smartphone", "iphone", "samsung", "galaxy", "xiaomi", "pixel", "realme", "poco", "oneplus"),
    "telefono": ("movil", "smartphone", "iphone", "samsung", "xiaomi"),
    "portatil": ("laptop", "macbook", "notebook", "lenovo", "hp", "asus", "acer", "msi"),
    "ordenador": ("pc", "portatil", "sobremesa", "macbook", "mini"),
    "auriculares": ("cascos", "airpods", "earbuds", "sony", "bose", "jbl", "sennheiser"),
    "reloj": ("garmin", "smartwatch", "apple watch", "amazfit", "polar", "coros", "forerunner"),
    "garmin": ("forerunner", "fenix", "epix", "instinct", "reloj"),
    "consola": ("ps5", "playstation", "switch", "nintendo", "xbox", "steam deck"),
    "freidora": ("airfryer", "cosori", "cecotec", "ninja", "philips"),
    "robot": ("aspirador", "roborock", "dreame", "roomba", "ecovacs"),
}

TEMP_TITLE_RE = re.compile(r"^(-?\d+)\s*°\s*-\s*(.+)$")
PRICE_NUM_RE = re.compile(r"(\d[\d.,]*)")
EURO_PRICE_RE = re.compile(
    r"(?:por|desde|solo|a|precio|ahora)?\s*(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:€|eur|euros)\b",
    re.IGNORECASE,
)
IMG_SRC_RE = re.compile(r'<img[^>]+src=["\']([^"\']+)["\']', re.IGNORECASE)
HTML_TAG_RE = re.compile(r"<[^>]+>")


def strip_accents_lower(text: str) -> str:
    norm = unicodedata.normalize("NFD", text or "")
    return "".join(ch for ch in norm if unicodedata.category(ch) != "Mn").lower()


def tokenize_clean(text: str) -> list[str]:
    clean = strip_accents_lower(text)
    return [t for t in re.findall(r"[a-z0-9]+", clean) if len(t) >= 2]


def expand_query_tokens(query: str) -> set[str]:
    base = tokenize_clean(query)
    expanded: set[str] = set(base)
    for tok in base:
        if tok in SYNONYMS:
            for syn in SYNONYMS[tok]:
                for sub in tokenize_clean(syn):
                    expanded.add(sub)
    return expanded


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


def extract_price_from_text(text: str) -> tuple[float | None, str | None]:
    clean = html.unescape(HTML_TAG_RE.sub(" ", text or ""))
    for m in EURO_PRICE_RE.finditer(clean):
        val = parse_price_number(m.group(1))
        if val is not None and val >= 1.0:
            price_str = f"{val:g} €" if val == int(val) else f"{val:.2f} €"
            return val, price_str
    return None, None


def detect_store_name(text: str) -> str | None:
    low = strip_accents_lower(text)
    for store in KNOWN_STORES:
        if strip_accents_lower(store) in low:
            return store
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

        price_num = parse_price_number(price_text)
        if price_num is None:
            price_num, extracted_txt = extract_price_from_text(title)
            if extracted_txt and not price_text:
                price_text = extracted_txt

        pub_iso: str | None = None
        pub_raw = (item.findtext("pubDate") or "").strip()
        if pub_raw:
            try:
                pub_iso = parsedate_to_datetime(pub_raw).astimezone(timezone.utc).isoformat()
            except Exception:
                pass

        store_label = f"{store} · Chollómetro" if store else "Chollómetro"
        deals.append(
            {
                "guid": guid,
                "title": title,
                "link": link,
                "price": price_num,
                "price_text": price_text,
                "store": store_label,
                "source_site": "Chollómetro",
                "is_editorial": False,
                "category": (item.findtext("category") or "").strip() or None,
                "temperature": temp,
                "image_url": image_url,
                "published_at": pub_iso,
            }
        )
    return deals


def parse_generic_feed(xml_text: str, source_name: str, default_category: str) -> list[dict[str, Any]]:
    deals: list[dict[str, Any]] = []
    try:
        root = ET.fromstring(xml_text)
    except ET.ParseError as exc:
        logger.debug("XML inválido en feed %s: %s", source_name, exc)
        return []

    rss_items = root.findall(".//item")
    atom_entries = root.findall(".//{http://www.w3.org/2005/Atom}entry") or root.findall(".//entry")
    nodes = rss_items if rss_items else atom_entries

    for node in nodes:
        is_atom = node.tag.endswith("entry")
        if is_atom:
            title_el = node.find("{http://www.w3.org/2005/Atom}title") or node.find("title")
            title = html.unescape((title_el.text if title_el is not None and title_el.text else "")).strip()
            link = ""
            for l_el in node.findall("{http://www.w3.org/2005/Atom}link") + node.findall("link"):
                rel = (l_el.attrib.get("rel") or "alternate").lower()
                href = (l_el.attrib.get("href") or l_el.text or "").strip()
                if href and rel in ("alternate", ""):
                    link = href
                    break
                if href and not link:
                    link = href
            id_el = node.find("{http://www.w3.org/2005/Atom}id") or node.find("id")
            guid = (id_el.text.strip() if id_el is not None and id_el.text else "") or link
            desc_el = (
                node.find("{http://www.w3.org/2005/Atom}content")
                or node.find("{http://www.w3.org/2005/Atom}summary")
                or node.find("content")
                or node.find("summary")
            )
            desc_raw = (desc_el.text if desc_el is not None and desc_el.text else "")
            pub_el = (
                node.find("{http://www.w3.org/2005/Atom}published")
                or node.find("{http://www.w3.org/2005/Atom}updated")
                or node.find("published")
                or node.find("updated")
            )
            pub_raw = (pub_el.text if pub_el is not None and pub_el.text else "").strip()
            cat_el = node.find("{http://www.w3.org/2005/Atom}category") or node.find("category")
            cat_val = (cat_el.attrib.get("term") or cat_el.text or "").strip() if cat_el is not None else ""
        else:
            title = html.unescape((node.findtext("title") or "")).strip()
            link = (node.findtext("link") or "").strip()
            guid = (node.findtext("guid") or link).strip()
            desc_raw = node.findtext("description") or ""
            for child in node:
                if child.tag.split("}")[-1].lower() == "encoded" and child.text:
                    desc_raw = f"{desc_raw} {child.text}"
            pub_raw = (node.findtext("pubDate") or "").strip()
            cat_val = (node.findtext("category") or "").strip()

        if not title or not link:
            continue

        image_url: str | None = None
        for child in node:
            ltag = child.tag.split("}")[-1].lower()
            if ltag in ("thumbnail", "content", "enclosure"):
                u = (child.attrib.get("url") or "").strip()
                mtype = (child.attrib.get("type") or "").lower()
                if u and (ltag != "enclosure" or not mtype or mtype.startswith("image/")):
                    image_url = u
                    break
        if not image_url and desc_raw:
            img_m = IMG_SRC_RE.search(desc_raw)
            if img_m:
                image_url = html.unescape(img_m.group(1)).strip()

        price_num, price_text = extract_price_from_text(f"{title} {desc_raw[:450]}")
        detected_store = detect_store_name(f"{title} {desc_raw[:350]}")
        store_label = f"{detected_store} · {source_name}" if detected_store else source_name

        pub_iso: str | None = None
        if pub_raw:
            try:
                pub_iso = parsedate_to_datetime(pub_raw).astimezone(timezone.utc).isoformat()
            except Exception:
                try:
                    pub_iso = datetime.fromisoformat(pub_raw.replace("Z", "+00:00")).astimezone(timezone.utc).isoformat()
                except Exception:
                    pass

        low_t = strip_accents_lower(title)
        score = 120 if any(k in low_t for k in ("minimo", "chollazo", "descuentazo", "mitad de precio", "50%", "60%", "70%")) else 95

        deals.append(
            {
                "guid": f"{source_name.lower()}:{guid}",
                "title": title,
                "link": link,
                "price": price_num,
                "price_text": price_text,
                "store": store_label,
                "source_site": source_name,
                "is_editorial": True,
                "category": cat_val or (default_category if default_category != "todas" else None),
                "temperature": score,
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


def fetch_single_feed(feed: dict[str, str]) -> tuple[str, list[dict[str, Any]]]:
    url = feed["url"]
    try:
        with httpx.Client(headers=DEFAULT_HEADERS, follow_redirects=True, timeout=httpx.Timeout(12.0, connect=6.0)) as client:
            resp = http_request_with_retry(client, "GET", url, retries=2)
            if resp.status_code != 200:
                return feed["source"], []
            if feed["kind"] == "chollometro":
                return feed["source"], parse_chollometro_rss(resp.text)
            return feed["source"], parse_generic_feed(resp.text, feed["source"], feed["category"])
    except Exception as exc:
        logger.debug("Error leyendo feed %s: %s", url, exc)
        return feed["source"], []


def check_prices(dry_run: bool = False) -> int:
    supabase = get_supabase()
    items = supabase.table("price_radar").select("*").eq("active", True).execute().data or []
    watches = [parse_watch_item(r) for r in items if r.get("product_name")]

    dedup: dict[str, dict[str, Any]] = {}
    ok_sources: set[str] = set()

    with ThreadPoolExecutor(max_workers=10) as pool:
        futures = [pool.submit(fetch_single_feed, feed) for feed in DEAL_FEEDS]
        for fut in as_completed(futures):
            src_name, parsed = fut.result()
            if parsed:
                ok_sources.add(src_name)
            for deal in parsed:
                prev = dedup.get(deal["guid"])
                if not prev or deal["temperature"] > prev["temperature"]:
                    dedup[deal["guid"]] = deal

    def sort_key(d: dict[str, Any]) -> tuple[int, str]:
        return (int(d.get("temperature") or 0), str(d.get("published_at") or ""))

    raw_deals = sorted(dedup.values(), key=sort_key, reverse=True)
    logger.info(
        "Ofertas únicas leídas: %d desde %d webs (%s)",
        len(raw_deals),
        len(ok_sources),
        ", ".join(sorted(ok_sources)),
    )
    if not raw_deals:
        return 0

    existing_guids: set[str] = set()
    deal_findings_available = True
    try:
        existing_rows = (
            supabase.table("deal_findings")
            .select("external_guid")
            .order("found_at", desc=True)
            .limit(400)
            .execute()
            .data
            or []
        )
        existing_guids = {str(r["external_guid"]) for r in existing_rows if r.get("external_guid")}
    except Exception:
        deal_findings_available = False

    now_iso = datetime.now(timezone.utc).isoformat()

    # Limpieza de hallazgos generales (>7 días sin alerta asociada) para mantener la BD ágil
    if deal_findings_available:
        try:
            cutoff_iso = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
            supabase.table("deal_findings").delete().is_("radar_id", "null").lt("found_at", cutoff_iso).execute()
        except Exception as exc:
            logger.debug("No se pudo limpiar deal_findings antiguo: %s", exc)

    # 1. Guardar Top 80 chollos multi-web generales en caché (para búsquedas instantáneas en la app)
    top_general = []
    per_source_cap: dict[str, int] = {}
    for d in raw_deals:
        src = str(d.get("source_site") or "Web")
        limit = 22 if src == "Chollómetro" else 8
        if per_source_cap.get(src, 0) >= limit:
            continue
        per_source_cap[src] = per_source_cap.get(src, 0) + 1
        top_general.append(d)
        if len(top_general) >= 80:
            break

    if deal_findings_available and top_general:
        general_records = [
            {
                "radar_id": None,
                "external_guid": d["guid"],
                "title": d["title"],
                "price": d["price"],
                "price_text": d["price_text"],
                "store": d["store"],
                "category": d["category"],
                "temperature": d["temperature"],
                "url": d["link"],
                "image_url": d["image_url"],
                "ai_verdict": f"Detectado en {d['source_site']}" + (f" · {d['price_text']}" if d["price_text"] else ""),
                "is_hot": bool(d["temperature"] >= 140 or d.get("is_editorial") and d["temperature"] >= 120),
                "published_at": d["published_at"],
                "found_at": now_iso,
            }
            for d in top_general
        ]
        try:
            # Solo insertamos nuevos para no pisar radar_id ni ai_verdict de matches específicos
            new_general = [r for r in general_records if r["external_guid"] not in existing_guids]
            if new_general:
                supabase.table("deal_findings").upsert(new_general, on_conflict="external_guid").execute()
                for r in new_general:
                    existing_guids.add(r["external_guid"])
        except Exception as exc:
            logger.debug("No se pudieron cachear top chollos multi-web: %s", exc)

    if not watches:
        logger.info("No hay alertas activas en price_radar; top multi-web cacheado (%d).", len(top_general))
        return 0

    # 2. Pre-filtrado inteligente con normalización y sinónimos en TODAS las webs
    all_tokens: set[str] = set()
    for w in watches:
        all_tokens.update(expand_query_tokens(w["query"]))

    chosen_indices: list[int] = []
    seen_idx: set[int] = set()
    if all_tokens:
        for idx, d in enumerate(raw_deals):
            hay_tokens = set(tokenize_clean(f"{d['title']} {d.get('category') or ''} {d.get('store') or ''}"))
            if hay_tokens & all_tokens:
                chosen_indices.append(idx)
                seen_idx.add(idx)

    for idx in range(len(raw_deals)):
        if len(chosen_indices) >= 120:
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
            "source": raw_deals[idx]["source_site"],
            "category": raw_deals[idx]["category"],
            "temp": raw_deals[idx]["temperature"],
        }
        for idx in chosen_indices[:120]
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

    with httpx.Client(timeout=httpx.Timeout(22.0, connect=8.0)) as client:
        ai_out = call_gemini_json(
            client,
            system_prompt=(
                "Eres un analista experto en chollos de España. Empareja cada producto/categoría vigilado con ofertas reales "
                "procedentes de múltiples webs españolas (Chollómetro, Blogdechollos, Ofertaman, Ofertitas, Xataka, etc.). "
                "Incluye coincidencias reales y sinónimos válidos (ej. 'Televisión 65\"' con Smart TV 65 pulgadas OLED/QLED/MiniLED). "
                "Respeta max_price si se indica. En ai_verdict da un veredicto de 1 frase corta."
            ),
            user_payload=json.dumps({"watches": watches, "deals": compact_pool}, ensure_ascii=False),
            response_schema=schema,
            temperature=0.15,
        )

    notified_items: list[tuple[dict[str, Any], dict[str, Any], str]] = []
    watch_map = {w["id"]: w for w in watches}

    for match in ai_out.get("matches", []):
        idx = int(match.get("idx", -1))
        if idx < 0 or idx >= len(raw_deals):
            continue
        deal = raw_deals[idx]
        watch = watch_map.get(match.get("watch_id")) or watches[0]

        if watch["max_price"] and deal["price"] and deal["price"] > watch["max_price"]:
            continue
        # Solo aplicar filtro de temperatura ° en Chollómetro; nunca descartar otras webs editoriales
        if not deal.get("is_editorial") and deal["temperature"] < watch["min_temp"]:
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
            "is_hot": bool(match.get("is_hot") or deal["temperature"] >= 140),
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
            notified_items.append((deal, watch, str(match.get("ai_verdict") or "")))

    for w in watches:
        supabase.table("price_radar").update({"last_checked_at": now_iso}).eq("id", w["id"]).execute()

    sent_count = 0
    if notified_items:
        logger.info("Nuevos chollos para alertas: %d", len(notified_items))
        if not dry_run:
            if len(notified_items) <= 3:
                for deal, watch, verdict in notified_items:
                    price_label = deal["price_text"] or (f"{deal['price']:.2f}€" if deal["price"] else "Ver oferta")
                    store_label = f" · {deal['store']}" if deal["store"] else ""
                    temp_prefix = f"{deal['temperature']}° " if not deal.get("is_editorial") else ""
                    send_push_notification(
                        title=f"🔥 Chollo {temp_prefix}({watch['query']})",
                        body=f"{deal['title']} — {price_label}{store_label}. {verdict}"[:220],
                        url="./?tab=prices",
                        tag=f"deal-{watch['id']}",
                        data={"url": deal["link"], "temperature": deal["temperature"]},
                    )
                    sent_count += 1
            else:
                first_deal, first_watch, _ = notified_items[0]
                send_push_notification(
                    title=f"🔥 {len(notified_items)} chollos nuevos en tu Radar",
                    body=f"Destacado ({first_watch['query']}): {first_deal['title']} ({first_deal['price_text'] or 'Ver oferta'})",
                    url="./?tab=prices",
                    tag="deals-digest",
                    data={"count": len(notified_items)},
                )
                sent_count = 1

    logger.info("Radar multi-web completado. Push enviadas: %d (dry_run=%s)", sent_count, dry_run)
    return 0


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description="Radar de chollos multi-web cada 12h.")
    parser.add_argument("--dry-run", action="store_true", help="Escanea y guarda en BD sin enviar Web Push.")
    args = parser.parse_args()
    raise SystemExit(check_prices(dry_run=args.dry_run))
