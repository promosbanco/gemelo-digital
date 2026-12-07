from __future__ import annotations

import argparse
import html
import json
import logging
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from typing import Any
from zoneinfo import ZoneInfo

import httpx

from jobs.db import call_gemini_json, get_env_optional, get_supabase, http_request_with_retry
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.crypto_x_digest")

MADRID_TZ = ZoneInfo("Europe/Madrid")
NEXT_DATA_RE = re.compile(r'<script id="__NEXT_DATA__" type="application/json">(.*?)</script>', re.S | re.I)
HTML_TAG_RE = re.compile(r"<[^>]+>")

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
            "description": "Titular corto en español (máximo 90 caracteres).",
        },
        "bullets": {
            "type": "ARRAY",
            "items": {"type": "STRING"},
            "description": "5 a 7 bullets claros y accionables resumiendo lo comentado hoy.",
        },
        "predictions": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "ticker": {"type": "STRING"},
                    "bias": {"type": "STRING", "enum": ["alcista", "bajista", "neutral"]},
                    "target_or_levels": {"type": "STRING"},
                    "timeframe": {"type": "STRING"},
                    "author_handle": {"type": "STRING"},
                    "source_url": {"type": "STRING"},
                },
                "required": ["ticker", "bias", "target_or_levels", "author_handle"],
            },
        },
        "by_profile": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "handle": {"type": "STRING"},
                    "summary": {"type": "STRING"},
                    "top_tweet_url": {"type": "STRING"},
                },
                "required": ["handle", "summary"],
            },
        },
    },
    "required": ["market_sentiment", "headline", "bullets", "predictions", "by_profile"],
}


def _parse_iso_dt(raw: str | None) -> str:
    if not raw:
        return datetime.now(timezone.utc).isoformat()
    try:
        dt = parsedate_to_datetime(raw)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        pass
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except Exception:
        return datetime.now(timezone.utc).isoformat()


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
        posts: list[dict[str, Any]] = []
        for entry in entries:
            tweet = (entry.get("content") or {}).get("tweet") or {}
            tweet_id = str(tweet.get("id_str") or tweet.get("id") or "")
            text = str(tweet.get("full_text") or tweet.get("text") or "").strip()
            if not tweet_id or not text:
                continue
            posts.append(
                {
                    "profile_id": profile.get("id"),
                    "tweet_id": tweet_id,
                    "handle": handle.lower(),
                    "content": text,
                    "posted_at": _parse_iso_dt(tweet.get("created_at")),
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


def run_crypto_x_digest(force: bool = False, dry_run: bool = False) -> int:
    now_madrid = datetime.now(MADRID_TZ)
    target_hour = int(get_env_optional("CRYPTO_DIGEST_HOUR_MADRID", "8") or "8")
    if not force and now_madrid.hour != target_hour:
        logger.info(
            "Hora actual Madrid %02d:%02d != %02d:00. Esperando al cron exacto.",
            now_madrid.hour,
            now_madrid.minute,
            target_hour,
        )
        return 0

    today_str = now_madrid.date().isoformat()
    apify_token = get_env_optional("APIFY_API_TOKEN")

    if dry_run:
        # En dry-run intentamos usar Supabase si existe, o perfiles por defecto si no hay BD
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
        res = supabase.table("crypto_x_profiles").select("*").eq("active", True).order("handle").execute()
        profiles = res.data or []
        if not profiles:
            supabase.table("crypto_x_profiles").upsert(DEFAULT_PROFILES, on_conflict="handle").execute()
            profiles = supabase.table("crypto_x_profiles").select("*").eq("active", True).order("handle").execute().data or []

    fetched_posts: list[dict[str, Any]] = []
    providers_used: set[str] = set()

    with httpx.Client(timeout=httpx.Timeout(12.0, connect=6.0)) as client:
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
            rss_posts = fetch_tweets_custom_rss(client, prof)
            if rss_posts:
                fetched_posts.extend(rss_posts)
                providers_used.add("rss")
                continue
            syn_posts = fetch_tweets_syndication(client, prof)
            if syn_posts:
                fetched_posts.extend(syn_posts)
                providers_used.add("x_syndication")
            else:
                logger.warning("@%s: sin tweets públicos en Syndication (considera APIFY_API_TOKEN o rss_url).", handle)

        now_iso = datetime.now(timezone.utc).isoformat()
        if not dry_run and supabase is not None:
            if fetched_posts:
                supabase.table("crypto_x_posts").upsert(
                    [{**p, "fetched_at": now_iso} for p in fetched_posts],
                    on_conflict="tweet_id",
                ).execute()
            for prof in profiles:
                if prof.get("id"):
                    supabase.table("crypto_x_profiles").update({"last_fetched_at": now_iso}).eq("id", prof["id"]).execute()

            since_72h = (datetime.now(timezone.utc) - timedelta(hours=72)).isoformat()
            handles = [str(p["handle"]).lstrip("@").lower() for p in profiles]
            db_posts = (
                supabase.table("crypto_x_posts")
                .select("handle, content, posted_at, url, likes, retweets")
                .in_("handle", handles)
                .gte("posted_at", since_72h)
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
                "headline": "Sin tweets recientes disponibles para analizar hoy",
                "bullets": [
                    "No se pudieron obtener posts recientes desde X Syndication para los perfiles activos.",
                    "Configura APIFY_API_TOKEN o una URL RSS por perfil para lectura garantizada.",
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
            compact_posts = [
                {
                    "handle": p["handle"],
                    "content": str(p["content"])[:500],
                    "posted_at": p.get("posted_at"),
                    "url": p.get("url"),
                    "likes": p.get("likes", 0),
                }
                for p in posts_for_ai
            ]
            ai_out = call_gemini_json(
                client,
                system_prompt=(
                    f"Hoy es {today_str}. Eres un analista crypto senior que resume en español los tweets de perfiles clave de X. "
                    "Extrae 5-7 bullets claros, predicciones concretas (ticker, sesgo, niveles, timeframe, @author_handle y source_url real) "
                    "y un resumen por perfil. No inventes datos ni URLs."
                ),
                user_payload=json.dumps(compact_posts, ensure_ascii=False),
                response_schema=DIGEST_SCHEMA,
                temperature=0.2,
                max_output_tokens=3072,
            )
            digest_payload = {
                "digest_date": today_str,
                "market_sentiment": ai_out.get("market_sentiment") or "neutral",
                "headline": ai_out.get("headline") or "Resumen diario Crypto X",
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

    sent_tag = {"alcista": "🟢 Alcista", "bajista": "🔴 Bajista", "mixto": "🟡 Mixto", "neutral": "⚪ Neutral"}.get(
        digest_payload["market_sentiment"],
        "₿ Crypto X",
    )
    first_bullet = (digest_payload.get("bullets") or [""])[0]
    send_push_notification(
        title=f"{sent_tag} · {digest_payload['headline'][:55]}",
        body=str(first_bullet)[:200] or f"Analizados {digest_payload['posts_analyzed']} posts de X.",
        url="./?tab=crypto",
        tag=f"crypto-x-{today_str}",
        data={"digest_date": today_str, "sentiment": digest_payload["market_sentiment"]},
    )
    logger.info("Resumen Crypto X diario completado (%s).", today_str)
    return 0


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    parser = argparse.ArgumentParser(description="Radar Crypto X (Twitter): resumen diario con Gemini.")
    parser.add_argument("--force", action="store_true", help="Ignora comprobación de hora en Madrid.")
    parser.add_argument("--dry-run", action="store_true", help="Ejecuta lectura y análisis sin guardar en BD ni enviar Push.")
    args = parser.parse_args()
    return run_crypto_x_digest(force=args.force, dry_run=args.dry_run)


if __name__ == "__main__":
    raise SystemExit(main())
