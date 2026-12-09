from __future__ import annotations

import argparse
import hashlib
import html
import json
import logging
import re
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from jobs.db import call_gemini_json, get_env_optional, get_supabase, http_request_with_retry
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.crypto_x_digest")

MADRID_TZ = ZoneInfo("Europe/Madrid")
CRYPTO_X_MAX_AGE = timedelta(days=7)
BROWSER_UA = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
NEXT_DATA_RE = re.compile(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', re.S | re.I)
HTML_TAG_RE = re.compile(r"<[^>]+>")
MONTH_MAP = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "oct": 10, "nov": 11, "dec": 12,
}

DEFAULT_PROFILES = [
    {"handle": "realalphawhale", "display_name": "RealAlphaWhale", "category": "Whales & Alpha", "active": True},
    {"handle": "royalkane_x", "display_name": "RoyalKane_X", "category": "Trading & Predicciones", "active": True},
]

DIGEST_SCHEMA: dict[str, Any] = {
    "type": "OBJECT",
    "properties": {
        "market_sentiment": {
            "type": "STRING",
            "enum": ["alcista", "bajista", "mixto", "neutral"],
        },
        "headline": {
            "type": "STRING",
            "description": "Titular predictivo ultra conciso en español (máx 95 caracteres) sobre qué va a acontecer ahora en el mercado crypto.",
        },
        "bullets": {
            "type": "ARRAY",
            "items": {"type": "STRING"},
            "description": "3 a 4 bullets prospectivos y sintéticos en español sobre lo que va a ocurrir próximamente (escenario BTC, ETH/Altcoins, catalizadores inmediatos y consenso o divergencia entre analistas). Prohibido resumir post por post.",
        },
        "predictions": {
            "type": "ARRAY",
            "description": "3 a 6 predicciones estructuradas ordenadas de más inminente (24-72h, Esta semana) a medio/largo plazo, cubriendo BTC, ETH, SOL/Altcoins y Macro si hay señal real.",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "ticker": {"type": "STRING"},
                    "bias": {"type": "STRING", "enum": ["alcista", "bajista", "neutral"]},
                    "scenario": {"type": "STRING", "description": "1 frase directa de qué se espera que acontezca próximamente."},
                    "target_or_levels": {"type": "STRING", "description": "Niveles clave: soportes, resistencias u objetivos."},
                    "catalyst": {"type": "STRING", "description": "Catalizador próximo o condición que activa el movimiento."},
                    "invalidation": {"type": "STRING", "description": "Nivel o condición que invalida esta predicción."},
                    "timeframe": {"type": "STRING", "description": "Ej. 24-72h, Esta semana, Medio plazo."},
                    "confidence": {"type": "STRING", "enum": ["alta", "media", "especulativa"]},
                    "author_handle": {"type": "STRING", "description": "Analista(s) que respaldan el escenario, ej. RealAlphaWhale o RealAlphaWhale, RoyalKane_X."},
                    "source_url": {"type": "STRING"},
                },
                "required": ["ticker", "bias", "scenario", "target_or_levels", "author_handle"],
            },
        },
        "by_profile": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "handle": {"type": "STRING"},
                    "summary": {"type": "STRING", "description": "Sesgo y previsión actual de este analista respecto a próximos movimientos."},
                    "top_tweet_url": {"type": "STRING"},
                },
                "required": ["handle", "summary"],
            },
        },
    },
    "required": ["market_sentiment", "headline", "bullets", "predictions", "by_profile"],
}


def fetch_live_crypto_quotes(client: httpx.Client) -> dict[str, dict[str, Any]]:
    """Obtiene precios spot actuales (CoinGecko + fallback Coinbase) para anclar predicciones."""
    quotes: dict[str, dict[str, Any]] = {}
    cg_map = {"bitcoin": "BTC", "ethereum": "ETH", "solana": "SOL"}
    try:
        resp = client.get(
            "https://api.coingecko.com/api/v3/simple/price",
            params={"ids": "bitcoin,ethereum,solana", "vs_currencies": "usd", "include_24hr_change": "true"},
            timeout=8.0,
        )
        if resp.status_code == 200:
            data = resp.json()
            for cg_id, sym in cg_map.items():
                entry = data.get(cg_id) or {}
                if entry.get("usd"):
                    quotes[sym] = {
                        "price": float(entry["usd"]),
                        "change_24h": round(float(entry.get("usd_24h_change") or 0), 2),
                        "source": "CoinGecko",
                    }
    except Exception as exc:
        logger.debug("CoinGecko fallo en crypto digest: %s", exc)

    for sym in ("BTC", "ETH", "SOL"):
        if sym in quotes:
            continue
        try:
            cb = client.get(f"https://api.coinbase.com/v2/prices/{sym}-USD/spot", timeout=6.0)
            if cb.status_code == 200:
                amt = float((cb.json().get("data") or {}).get("amount") or 0)
                if amt > 0:
                    quotes[sym] = {"price": amt, "change_24h": 0.0, "source": "Coinbase"}
        except Exception:
            pass
    return quotes


def _parse_iso_or_none(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        dt = parsedate_to_datetime(raw)
        return dt.astimezone(timezone.utc)
    except Exception:
        pass
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def _parse_iso_dt(raw: str | None) -> str:
    dt = _parse_iso_or_none(raw)
    return (dt or datetime.now(timezone.utc)).isoformat()


def _parse_x_relative_or_short_date(token: str, now_dt: datetime) -> datetime | None:
    clean = token.strip()
    if not clean:
        return None
    rel = re.match(r"^(\d+)\s*([smhd])$", clean, re.I)
    if rel:
        val = int(rel.group(1))
        unit = rel.group(2).lower()
        delta_map = {
            "s": timedelta(seconds=val),
            "m": timedelta(minutes=val),
            "h": timedelta(hours=val),
            "d": timedelta(days=val),
        }
        return now_dt - delta_map[unit]
    m = re.match(
        r"^(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+(\d{1,2})(?:,\s*(\d{4}))?$",
        clean,
        re.I,
    )
    if m:
        month_num = MONTH_MAP[m.group(1).lower()]
        day_num = int(m.group(2))
        year_num = int(m.group(3)) if m.group(3) else now_dt.year
        dt = datetime(year_num, month_num, day_num, 12, 0, tzinfo=timezone.utc)
        if not m.group(3) and dt - now_dt > timedelta(days=2):
            dt = dt.replace(year=year_num - 1)
        return dt
    return None


def _clean_jina_tweet_block(raw_block: str, handle: str) -> str:
    txt = re.sub(r"!\[[^\]]*\]\([^)]*\)", " ", raw_block)

    def _repl_link(m: re.Match[str]) -> str:
        label = (m.group(1) or "").strip()
        url = m.group(2) or ""
        if not label or re.match(r"^Image\b", label, re.I):
            return " "
        if "/status/" in url and re.match(
            r"^(\d+[smhd]|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2})",
            label,
            re.I,
        ):
            return " "
        return f" {label} "

    txt = re.sub(r"\[([^\]]*)\]\(([^)]+)\)", _repl_link, txt)
    txt = re.sub(r"^\*+\s*", "", txt, flags=re.M)
    txt = re.sub(r"\bPinned\b", " ", txt, flags=re.I)
    txt = re.sub(rf"@{re.escape(handle)}\b", " ", txt, flags=re.I)
    txt = re.sub(r"\bShow more\b", " ", txt, flags=re.I)
    txt = re.sub(r"(?:\s+\d+(?:[.,]\d+)?[KM]?){2,6}\s*$", "", txt, flags=re.I)
    txt = re.sub(r"\s+", " ", txt).strip()
    return txt[:1600]


def _hydrate_tweet_by_id(
    client: httpx.Client,
    handle: str,
    tweet_id: str,
    profile_id: Any = None,
) -> dict[str, Any] | None:
    """Hidrata un tweet real por su ID usando FxTwitter con fallback a Syndication."""
    clean_handle = handle.lstrip("@").strip()
    handle_lower = clean_handle.lower()
    headers = {"User-Agent": BROWSER_UA}

    # 1. Primario: api.fxtwitter.com (devuelve texto íntegro, fecha exacta UTC y quote)
    try:
        resp = client.get(
            f"https://api.fxtwitter.com/{clean_handle}/status/{tweet_id}",
            headers=headers,
            timeout=8.0,
        )
        if resp.status_code == 200 and resp.text.strip():
            data = resp.json()
            tweet = data.get("tweet") if isinstance(data, dict) else None
            if isinstance(tweet, dict):
                author_obj = tweet.get("author") if isinstance(tweet.get("author"), dict) else {}
                author_sn = str(author_obj.get("screen_name") or "").lstrip("@").lower()
                if author_sn and author_sn != handle_lower:
                    return None
                text = str(tweet.get("text") or "").strip()
                quote_obj = tweet.get("quote") if isinstance(tweet.get("quote"), dict) else None
                if quote_obj and quote_obj.get("text"):
                    q_author = str(((quote_obj.get("author") or {}).get("screen_name")) or "").lstrip("@")
                    q_prefix = f"[Cita a @{q_author}]" if q_author else "[Cita]"
                    text = f"{text}\n{q_prefix}: {str(quote_obj['text']).strip()}"
                posted_dt = _parse_iso_or_none(tweet.get("created_at"))
                if text:
                    return {
                        "profile_id": profile_id,
                        "tweet_id": str(tweet.get("id") or tweet_id),
                        "handle": handle_lower,
                        "content": text[:2400],
                        "posted_at": posted_dt.isoformat() if posted_dt else None,
                        "posted_dt": posted_dt,
                        "url": str(tweet.get("url") or f"https://x.com/{clean_handle}/status/{tweet_id}"),
                        "likes": int(tweet.get("likes") or 0),
                        "retweets": int(tweet.get("retweets") or 0),
                    }
    except Exception as exc:
        logger.debug("FxTwitter fallo %s/%s: %s", clean_handle, tweet_id, exc)

    # 2. Fallback: cdn.syndication.twimg.com/tweet-result
    try:
        resp2 = client.get(
            f"https://cdn.syndication.twimg.com/tweet-result?id={tweet_id}&token=a",
            headers=headers,
            timeout=8.0,
        )
        if resp2.status_code == 200 and resp2.text.strip():
            tw = resp2.json()
            if isinstance(tw, dict):
                user_obj = tw.get("user") if isinstance(tw.get("user"), dict) else {}
                user_sn = str(user_obj.get("screen_name") or "").lstrip("@").lower()
                if user_sn and user_sn != handle_lower:
                    return None
                text = str(tw.get("text") or tw.get("full_text") or "").strip()
                posted_dt = _parse_iso_or_none(tw.get("created_at"))
                if text:
                    return {
                        "profile_id": profile_id,
                        "tweet_id": str(tw.get("id_str") or tweet_id),
                        "handle": handle_lower,
                        "content": text[:2400],
                        "posted_at": posted_dt.isoformat() if posted_dt else None,
                        "posted_dt": posted_dt,
                        "url": f"https://x.com/{clean_handle}/status/{tweet_id}",
                        "likes": int(tw.get("favorite_count") or 0),
                        "retweets": int(tw.get("retweet_count") or 0),
                    }
    except Exception as exc:
        logger.debug("Syndication tweet-result fallo %s/%s: %s", clean_handle, tweet_id, exc)

    return None


def _parse_jina_markdown_fallback(
    client: httpx.Client,
    profile: dict[str, Any],
    now_dt: datetime,
    cutoff_dt: datetime,
) -> list[dict[str, Any]]:
    handle = str(profile.get("handle") or "").lstrip("@").strip()
    handle_lower = handle.lower()
    url = f"https://r.jina.ai/https://x.com/{handle}"
    try:
        resp = http_request_with_retry(
            client,
            "GET",
            url,
            headers={
                "User-Agent": BROWSER_UA,
                "X-No-Cache": "true",
                "X-Wait-For-Selector": "article",
                "X-Timeout": "18",
            },
            follow_redirects=True,
            retries=2,
            timeout=24.0,
        )
        if resp.status_code != 200:
            return []
        md = resp.text
    except Exception as exc:
        logger.debug("Jina X markdown fallo para @%s: %s", handle, exc)
        return []

    marker = re.search(r"['’]s posts\b", md, re.I)
    sliced = md[marker.start():] if marker else md
    end_m = re.search(r"\n(?:##\s+Log in or sign up for X|Don['’]t miss what['’]s happening)", sliced, re.I)
    if end_m:
        sliced = sliced[:end_m.start()]

    blocks = [b.strip() for b in re.split(r"\n(?=\*\s{2,})", sliced) if b.strip().startswith("*")]
    posts: list[dict[str, Any]] = []

    for block in blocks[:18]:
        is_pinned = bool(re.match(r"^\*\s+Pinned\b", block, re.I))
        status_m = re.search(r"https?://(?:x|twitter)\.com/([A-Za-z0-9_]+)/status/(\d+)", block, re.I)
        tweet_id = status_m.group(2) if status_m else ""
        status_url = status_m.group(0) if status_m else f"https://x.com/{handle}"

        if tweet_id:
            hydrated = _hydrate_tweet_by_id(client, handle, tweet_id, profile_id=profile.get("id"))
            if hydrated:
                h_dt = hydrated.pop("posted_dt", None)
                if h_dt is not None and h_dt < cutoff_dt:
                    continue
                if not hydrated.get("posted_at"):
                    hydrated["posted_at"] = now_dt.isoformat()
                posts.append(hydrated)
                continue

        t_m = re.search(
            r"\[(\d+\s*[smhd]|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s+\d{1,2}(?:,\s*\d{4})?)\]\(https?://(?:x|twitter)\.com/[^)]+\)",
            block,
            re.I,
        )
        posted_dt = _parse_x_relative_or_short_date(t_m.group(1), now_dt) if t_m else None
        if posted_dt is None:
            bare_m = re.search(r"\b(\d+[smhd])\b", block)
            if bare_m:
                posted_dt = _parse_x_relative_or_short_date(bare_m.group(1), now_dt)

        if posted_dt is not None and posted_dt < cutoff_dt:
            continue
        if is_pinned and posted_dt is None:
            continue

        content = _clean_jina_tweet_block(block, handle)
        if not content or len(content) < 25:
            continue

        if not tweet_id:
            digest_hex = hashlib.sha1(content[:140].encode("utf-8")).hexdigest()[:12]
            tweet_id = f"jina_{handle_lower}_{digest_hex}"

        posts.append(
            {
                "profile_id": profile.get("id"),
                "tweet_id": tweet_id,
                "handle": handle_lower,
                "content": content,
                "posted_at": (posted_dt or now_dt).isoformat(),
                "url": status_url,
                "likes": 0,
                "retweets": 0,
            }
        )

    return posts


def fetch_tweets_jina_x(
    client: httpx.Client,
    profile: dict[str, Any],
) -> list[dict[str, Any]]:
    handle = str(profile.get("handle") or "").lstrip("@").strip()
    if not handle:
        return []
    now_dt = datetime.now(timezone.utc)
    cutoff_dt = now_dt - CRYPTO_X_MAX_AGE
    url = f"https://r.jina.ai/https://x.com/{handle}"

    candidate_ids: list[str] = []
    try:
        resp = http_request_with_retry(
            client,
            "GET",
            url,
            headers={
                "User-Agent": BROWSER_UA,
                "X-No-Cache": "true",
                "X-Wait-For-Selector": "article",
                "X-Return-Format": "html",
                "X-Timeout": "18",
            },
            follow_redirects=True,
            retries=2,
            timeout=24.0,
        )
        if resp.status_code == 200 and resp.text:
            html_txt = resp.text
            own_ids = re.findall(rf"/{re.escape(handle)}/status/(\d+)", html_txt, re.I)
            any_ids = re.findall(r"/status/(\d+)", html_txt, re.I)
            seen_ids: set[str] = set()
            for tid in own_ids + any_ids:
                if tid not in seen_ids:
                    seen_ids.add(tid)
                    candidate_ids.append(tid)
    except Exception as exc:
        logger.debug("Jina X HTML fallo para @%s: %s", handle, exc)

    if candidate_ids:
        candidate_ids.sort(key=lambda tid: int(tid), reverse=True)
        target_ids = candidate_ids[:12]
        hydrated_posts: list[dict[str, Any]] = []
        with ThreadPoolExecutor(max_workers=4) as pool:
            futs = [pool.submit(_hydrate_tweet_by_id, client, handle, tid, profile.get("id")) for tid in target_ids]
            for fut in as_completed(futs):
                item = fut.result()
                if not item:
                    continue
                p_dt = item.pop("posted_dt", None)
                if p_dt is not None and p_dt < cutoff_dt:
                    continue
                if not item.get("posted_at"):
                    item["posted_at"] = now_dt.isoformat()
                hydrated_posts.append(item)
        if hydrated_posts:
            hydrated_posts.sort(key=lambda p: p.get("posted_at") or "", reverse=True)
            return hydrated_posts

    return _parse_jina_markdown_fallback(client, profile, now_dt, cutoff_dt)


def fetch_tweets_apify(
    client: httpx.Client,
    profiles: list[dict[str, Any]],
    apify_token: str,
) -> list[dict[str, Any]]:
    handles = [str(p["handle"]).lstrip("@").lower() for p in profiles if p.get("handle")]
    if not apify_token or not handles:
        return []
    profile_map = {str(p["handle"]).lstrip("@").lower(): p.get("id") for p in profiles}

    endpoint = (
        "https://api.apify.com/v2/acts/apidojo~tweet-scraper/run-sync-get-dataset-items"
        f"?token={apify_token}&timeout=25"
    )
    try:
        resp = client.post(
            endpoint,
            json={"twitterHandles": handles, "maxItems": len(handles) * 15, "sort": "Latest"},
            timeout=28.0,
        )
        if resp.status_code != 200:
            logger.warning("Apify HTTP %s: %s", resp.status_code, resp.text[:160])
            return []
        rows = resp.json()
        if not isinstance(rows, list):
            return []
        posts: list[dict[str, Any]] = []
        for row in rows:
            author = row.get("author") if isinstance(row.get("author"), dict) else {}
            handle = str(author.get("userName") or row.get("username") or row.get("handle") or "").lstrip("@").lower()
            tweet_id = str(row.get("id") or row.get("tweetId") or "")
            content = str(row.get("text") or row.get("fullText") or "").strip()
            if not handle or not tweet_id or not content:
                continue
            posts.append(
                {
                    "profile_id": profile_map.get(handle),
                    "tweet_id": tweet_id,
                    "handle": handle,
                    "content": content,
                    "posted_at": _parse_iso_dt(row.get("createdAt") or row.get("created_at")),
                    "url": str(row.get("url") or f"https://x.com/{handle}/status/{tweet_id}"),
                    "likes": int(row.get("likeCount") or row.get("favorite_count") or 0),
                    "retweets": int(row.get("retweetCount") or row.get("retweet_count") or 0),
                }
            )
        return posts
    except Exception as exc:
        logger.warning("Error llamando a Apify: %s", exc)
        return []


def fetch_tweets_syndication(
    client: httpx.Client,
    profile: dict[str, Any],
) -> list[dict[str, Any]]:
    handle = str(profile.get("handle") or "").lstrip("@").strip()
    if not handle:
        return []
    url = f"https://syndication.twitter.com/srv/timeline-profile/screen-name/{handle}"
    headers = {
        "User-Agent": (
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
        )
    }
    try:
        resp = http_request_with_retry(client, "GET", url, headers=headers, follow_redirects=True, retries=2)
        if resp.status_code != 200:
            return []
        match = NEXT_DATA_RE.search(resp.text)
        if not match:
            return []
        payload = json.loads(match.group(1))
        entries = (
            payload.get("props", {})
            .get("pageProps", {})
            .get("timeline", {})
            .get("entries", [])
        )
        cutoff_dt = datetime.now(timezone.utc) - CRYPTO_X_MAX_AGE
        posts: list[dict[str, Any]] = []
        for entry in entries:
            tweet = (entry.get("content") or {}).get("tweet") or {}
            tweet_id = str(tweet.get("id_str") or tweet.get("id") or "")
            text = str(tweet.get("full_text") or tweet.get("text") or "").strip()
            if not tweet_id or not text:
                continue
            posted_dt = _parse_iso_or_none(tweet.get("created_at"))
            if posted_dt is None or posted_dt < cutoff_dt:
                continue
            posts.append(
                {
                    "profile_id": profile.get("id"),
                    "tweet_id": tweet_id,
                    "handle": handle.lower(),
                    "content": text,
                    "posted_at": posted_dt.isoformat(),
                    "url": f"https://x.com/{handle}/status/{tweet_id}",
                    "likes": int(tweet.get("favorite_count") or 0),
                    "retweets": int(tweet.get("retweet_count") or 0),
                }
            )
        return posts
    except Exception as exc:
        logger.debug("Syndication fallo para @%s: %s", handle, exc)
        return []


def fetch_tweets_custom_rss(
    client: httpx.Client,
    profile: dict[str, Any],
) -> list[dict[str, Any]]:
    rss_url = str(profile.get("rss_url") or "").strip()
    if not rss_url:
        return []
    handle = str(profile.get("handle") or "").lstrip("@").lower()
    try:
        resp = http_request_with_retry(client, "GET", rss_url, follow_redirects=True, retries=2)
        if resp.status_code != 200:
            return []
        root = ET.fromstring(resp.text)
        items = root.findall(".//item") or root.findall(".//{http://www.w3.org/2005/Atom}entry")
        posts: list[dict[str, Any]] = []
        for node in items[:20]:
            title = (node.findtext("title") or "").strip()
            desc = node.findtext("description") or ""
            link = (node.findtext("link") or "").strip()
            if not link:
                l_el = node.find("{http://www.w3.org/2005/Atom}link")
                if l_el is not None:
                    link = (l_el.attrib.get("href") or "").strip()
            guid = (node.findtext("guid") or link).strip()
            pub = (node.findtext("pubDate") or node.findtext("published") or "").strip()
            clean_txt = html.unescape(HTML_TAG_RE.sub(" ", desc or title)).strip()
            if not clean_txt or not guid:
                continue
            tid_match = re.search(r"status/(\d+)", link or guid)
            tweet_id = tid_match.group(1) if tid_match else f"rss_{handle}_{guid[-24:]}"
            posts.append(
                {
                    "profile_id": profile.get("id"),
                    "tweet_id": tweet_id,
                    "handle": handle,
                    "content": clean_txt[:800],
                    "posted_at": _parse_iso_dt(pub),
                    "url": link or f"https://x.com/{handle}",
                    "likes": 0,
                    "retweets": 0,
                }
            )
        return posts
    except Exception as exc:
        logger.debug("RSS fallo para @%s: %s", handle, exc)
        return []


def _was_sent_today(supabase: Any, state_key: str, today_str: str) -> bool:
    try:
        res = supabase.table("app_integrations").select("config").eq("provider", state_key).limit(1).execute()
        rows = res.data or []
        if rows:
            cfg = rows[0].get("config") or {}
            return cfg.get("last_sent_date") == today_str
    except Exception:
        pass
    return False


def _mark_sent_today(supabase: Any, state_key: str, today_str: str) -> None:
    try:
        supabase.table("app_integrations").upsert(
            {
                "provider": state_key,
                "config": {
                    "last_sent_date": today_str,
                    "sent_at": datetime.now(timezone.utc).isoformat(),
                },
            },
            on_conflict="provider",
        ).execute()
    except Exception as exc:
        logger.debug("No se pudo guardar estado push %s: %s", state_key, exc)


def run_crypto_x_digest(force: bool = False, dry_run: bool = False, no_push: bool = False) -> int:
    now_utc = datetime.now(timezone.utc)
    today_utc = now_utc.date().isoformat()
    slot = "11" if now_utc.hour < 16 else "21"
    state_key = f"crypto_refresh_state_{slot}"

    now_madrid = now_utc.astimezone(MADRID_TZ)
    today_str = now_madrid.date().isoformat()
    apify_token = get_env_optional("APIFY_API_TOKEN")

    if dry_run:
        profiles = list(DEFAULT_PROFILES)
        supabase = None
        try:
            supabase = get_supabase()
            res = supabase.table("crypto_x_profiles").select("*").eq("active", True).order("handle").execute()
            if res.data:
                profiles = res.data
        except Exception:
            pass
    else:
        supabase = get_supabase()
        if not force:
            if _was_sent_today(supabase, state_key, today_utc):
                logger.info("Tramo %s:00 UTC ya actualizado hoy (%s). Omitiendo.", slot, today_utc)
                return 0
        res = supabase.table("crypto_x_profiles").select("*").eq("active", True).order("handle").execute()
        profiles = res.data or []
        if not profiles:
            supabase.table("crypto_x_profiles").upsert(DEFAULT_PROFILES, on_conflict="handle").execute()
            profiles = supabase.table("crypto_x_profiles").select("*").eq("active", True).order("handle").execute().data or []

    fetched_posts: list[dict[str, Any]] = []
    providers_used: set[str] = set()

    with httpx.Client(timeout=httpx.Timeout(16.0, connect=6.0)) as client:
        if apify_token:
            apify_posts = fetch_tweets_apify(client, profiles, apify_token)
            if apify_posts:
                fetched_posts.extend(apify_posts)
                providers_used.add("apify")

        covered = {p["handle"] for p in fetched_posts}
        for prof in profiles:
            handle = str(prof["handle"]).lstrip("@").lower()
            if handle in covered:
                continue
            prof_posts: list[dict[str, Any]] = []
            seen_ids: set[str] = set()

            rss_posts = fetch_tweets_custom_rss(client, prof)
            if rss_posts:
                providers_used.add("rss")
                for p in rss_posts:
                    if p["tweet_id"] not in seen_ids:
                        seen_ids.add(p["tweet_id"])
                        prof_posts.append(p)

            if not prof_posts:
                jina_posts = fetch_tweets_jina_x(client, prof)
                if jina_posts:
                    providers_used.add("jina_x")
                    for p in jina_posts:
                        if p["tweet_id"] not in seen_ids:
                            seen_ids.add(p["tweet_id"])
                            prof_posts.append(p)

                syn_posts = fetch_tweets_syndication(client, prof)
                if syn_posts:
                    providers_used.add("x_syndication")
                    for p in syn_posts:
                        norm_prefix = p["content"][:60].lower()
                        already_text = any(x["content"][:60].lower() == norm_prefix for x in prof_posts)
                        if p["tweet_id"] not in seen_ids and not already_text:
                            seen_ids.add(p["tweet_id"])
                            prof_posts.append(p)

            if prof_posts:
                fetched_posts.extend(prof_posts)
            else:
                logger.warning("@%s: sin tweets públicos en los últimos 7 días.", handle)

        now_iso = datetime.now(timezone.utc).isoformat()
        if not dry_run and supabase is not None:
            if fetched_posts:
                supabase.table("crypto_x_posts").upsert(
                    [{**p, "fetched_at": now_iso} for p in fetched_posts],
                    on_conflict="tweet_id",
                ).execute()
                handles_with_real_ids = {
                    p["handle"] for p in fetched_posts if str(p.get("tweet_id") or "").isdigit()
                }
                for h_clean in handles_with_real_ids:
                    try:
                        supabase.table("crypto_x_posts").delete().eq("handle", h_clean).like("tweet_id", f"jina_{h_clean}_%").execute()
                    except Exception as exc:
                        logger.debug("Limpieza jina_* para @%s: %s", h_clean, exc)
            for prof in profiles:
                if prof.get("id"):
                    supabase.table("crypto_x_profiles").update({"last_fetched_at": now_iso}).eq("id", prof["id"]).execute()

            since_7d = (datetime.now(timezone.utc) - CRYPTO_X_MAX_AGE).isoformat()
            handles = [str(p["handle"]).lstrip("@").lower() for p in profiles]
            db_posts = (
                supabase.table("crypto_x_posts")
                .select("handle, content, posted_at, url, likes, retweets")
                .in_("handle", handles)
                .gte("posted_at", since_7d)
                .order("posted_at", desc=True)
                .limit(45)
                .execute()
                .data
                or []
            )
            posts_for_ai = db_posts or fetched_posts[:35]
        else:
            posts_for_ai = fetched_posts[:35]

        logger.info("Posts obtenidos: %d | Para analizar: %d | Proveedores: %s", len(fetched_posts), len(posts_for_ai), ", ".join(sorted(providers_used)) or "ninguno")

        if not posts_for_ai:
            digest_payload = {
                "digest_date": today_str,
                "market_sentiment": "neutral",
                "headline": "Sin publicaciones recientes de mercado en los perfiles seguidos",
                "bullets": [
                    "No se han encontrado posts recientes (últimos 7 días) con análisis de mercado.",
                    "Puedes añadir una URL RSS por perfil o configurar APIFY_API_TOKEN como respaldo adicional.",
                ],
                "predictions": [],
                "by_profile": [
                    {
                        "handle": str(p.get("display_name") or p["handle"]),
                        "summary": "Sin publicaciones recientes capturadas.",
                        "top_tweet_url": f"https://x.com/{p['handle']}",
                    }
                    for p in profiles
                ],
                "posts_analyzed": 0,
                "model_used": "none",
            }
        else:
            live_quotes = fetch_live_crypto_quotes(client)
            compact_posts = [
                {
                    "handle": p["handle"],
                    "content": str(p["content"])[:700],
                    "posted_at": p.get("posted_at"),
                    "url": p.get("url"),
                    "likes": p.get("likes", 0),
                }
                for p in posts_for_ai
            ]
            ai_out = call_gemini_json(
                client,
                system_prompt=(
                    f"Hoy es {today_str} ({now_utc.strftime('%H:%M')} UTC). Eres un estratega crypto senior que consolida en español las señales de X "
                    "para construir un radar vivo de PREDICCIONES SOBRE LO QUE VA A ACONTECER PRÓXIMAMENTE en el mercado crypto. "
                    "PROHIBIDO hacer un resumen post por post o empezar frases con 'En su post @X dijo...'. "
                    "Descarta bromas personales, autobombo sobre aciertos pasados, spam o sorteos. "
                    "Extrae y fusiona únicamente tesis hacia adelante: próximos movimientos esperados, escenarios alcista/bajista, niveles clave (soportes/resistencias/objetivos), "
                    "catalizadores próximos, invalidación y consenso o divergencia entre analistas. "
                    "Ordena `predictions` de lo más inminente (24-72h, Esta semana) a medio/largo plazo, cubriendo BTC, ETH, SOL/Altcoins y Macro si hay señal real. "
                    "Usa `live_market_prices` para anclar los precios reales actuales y descarta cifras viejas fuera de mercado. "
                    "No inventes datos ni URLs."
                ),
                user_payload=json.dumps(
                    {"today": today_str, "live_market_prices": live_quotes, "recent_posts": compact_posts},
                    ensure_ascii=False,
                ),
                response_schema=DIGEST_SCHEMA,
                temperature=0.2,
                max_output_tokens=3072,
            )
            digest_payload = {
                "digest_date": today_str,
                "market_sentiment": ai_out.get("market_sentiment") or "neutral",
                "headline": ai_out.get("headline") or "Predicciones Crypto X",
                "bullets": ai_out.get("bullets") or [],
                "predictions": ai_out.get("predictions") or [],
                "by_profile": ai_out.get("by_profile") or [],
                "posts_analyzed": len(compact_posts),
                "model_used": "gemini-flash",
            }

    if dry_run:
        print(json.dumps(digest_payload, ensure_ascii=False, indent=2))
        return 0

    supabase.table("crypto_daily_digests").upsert(digest_payload, on_conflict="digest_date").execute()
    _mark_sent_today(supabase, state_key, today_utc)

    if not no_push:
        sent_tag = {"alcista": "🟢 Alcista", "bajista": "🔴 Bajista", "mixto": "🟡 Mixto", "neutral": "⚪ Neutral"}.get(
            digest_payload["market_sentiment"],
            "₿ Crypto X",
        )
        first_bullet = (digest_payload.get("bullets") or [""])[0]
        send_push_notification(
            title=f"{sent_tag} · {digest_payload['headline'][:55]}",
            body=str(first_bullet)[:200] or f"Analizadas {digest_payload['posts_analyzed']} señales de X.",
            url="./?tab=crypto",
            tag=f"crypto-x-{today_utc}-{slot}",
            data={"digest_date": today_str, "sentiment": digest_payload["market_sentiment"]},
        )
    logger.info("Predicciones Crypto X actualizadas (%s · tramo %s:00 UTC).", today_str, slot)
    return 0


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description="Radar Crypto X (Twitter): resumen diario con Gemini.")
    parser.add_argument("--force", action="store_true", help="Ignora comprobación de hora en Madrid.")
    parser.add_argument("--dry-run", action="store_true", help="Ejecuta lectura y análisis sin guardar en BD ni enviar Push.")
    parser.add_argument("--no-push", action="store_true", help="Guarda en BD pero omite la notificación Push.")
    args = parser.parse_args()
    return run_crypto_x_digest(force=args.force, dry_run=args.dry_run, no_push=args.no_push)


if __name__ == "__main__":
    raise SystemExit(main())
