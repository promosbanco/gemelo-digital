from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx

from jobs.db import get_supabase, http_request_with_retry
from jobs.send_push import send_push_notification

logger = logging.getLogger("jobs.crypto_alerts")

COOLDOWN_HOURS = 4
DEFAULT_SIGNAL_CHANGE_PCT = 5.0

COINGECKO_IDS: dict[str, str] = {
    "BTC": "bitcoin",
    "ETH": "ethereum",
    "SOL": "solana",
    "ADA": "cardano",
    "XRP": "ripple",
    "DOT": "polkadot",
    "AVAX": "avalanche-2",
    "LINK": "chainlink",
    "MATIC": "matic-network",
    "POL": "polygon-ecosystem-token",
    "BNB": "binancecoin",
    "DOGE": "dogecoin",
    "LTC": "litecoin",
    "UNI": "uniswap",
    "ATOM": "cosmos",
    "ARB": "arbitrum",
    "OP": "optimism",
    "SUI": "sui",
    "TON": "the-open-network",
}


def parse_iso_datetime(raw: str | None) -> datetime | None:
    if not raw:
        return None
    try:
        cleaned = raw.replace("Z", "+00:00")
        dt = datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except ValueError:
        return None


def fetch_from_binance(client: httpx.Client, symbol: str) -> dict[str, Any] | None:
    pair = f"{symbol}USDT"
    url = "https://api.binance.com/api/v3/ticker/24hr"
    try:
        resp = http_request_with_retry(client, "GET", url, params={"symbol": pair}, retries=2)
        if resp.status_code != 200:
            return None
        data = resp.json()
        price = float(data["lastPrice"])
        change_24h = float(data["priceChangePercent"])
        return {"price": price, "change_24h": change_24h, "source": "Binance"}
    except Exception as exc:
        logger.debug("Binance no disponible para %s: %s", symbol, exc)
        return None


def fetch_from_coingecko(client: httpx.Client, symbol: str) -> dict[str, Any] | None:
    coin_id = COINGECKO_IDS.get(symbol)
    if not coin_id:
        search_resp = http_request_with_retry(
            client,
            "GET",
            "https://api.coingecko.com/api/v3/search",
            params={"query": symbol},
            retries=2,
        )
        if search_resp.status_code == 200:
            coins = search_resp.json().get("coins", [])
            for coin in coins:
                if str(coin.get("symbol", "")).upper() == symbol:
                    coin_id = coin.get("id")
                    break
    if not coin_id:
        return None

    resp = http_request_with_retry(
        client,
        "GET",
        "https://api.coingecko.com/api/v3/simple/price",
        params={"ids": coin_id, "vs_currencies": "usd", "include_24hr_change": "true"},
        retries=2,
    )
    if resp.status_code != 200:
        return None
    entry = resp.json().get(coin_id)
    if not entry or "usd" not in entry:
        return None
    return {
        "price": float(entry["usd"]),
        "change_24h": float(entry.get("usd_24h_change") or 0.0),
        "source": "CoinGecko",
    }


def get_crypto_quote(client: httpx.Client, symbol: str) -> dict[str, Any] | None:
    quote = fetch_from_binance(client, symbol)
    if quote is not None:
        return quote
    return fetch_from_coingecko(client, symbol)


def evaluate_alerts() -> int:
    supabase = get_supabase()
    res = supabase.table("crypto_alerts").select("*").eq("active", True).execute()
    alerts = res.data or []

    if not alerts:
        logger.info("No hay alertas crypto activas.")
        return 0

    now = datetime.now(timezone.utc)
    cooldown_delta = timedelta(hours=COOLDOWN_HOURS)
    quotes_cache: dict[str, dict[str, Any] | None] = {}
    triggered_count = 0

    with httpx.Client(timeout=httpx.Timeout(12.0, connect=6.0)) as client:
        for alert in alerts:
            alert_id = alert["id"]
            symbol = str(alert["symbol"]).strip().upper()
            condition = alert["condition"]
            threshold = float(alert["threshold"]) if alert.get("threshold") is not None else None
            last_triggered = parse_iso_datetime(alert.get("last_triggered_at"))

            if last_triggered and (now - last_triggered) < cooldown_delta:
                logger.info("Cooldown activo (<%dh) para %s (%s). Omitiendo.", COOLDOWN_HOURS, symbol, condition)
                continue

            if symbol not in quotes_cache:
                quotes_cache[symbol] = get_crypto_quote(client, symbol)

            quote = quotes_cache[symbol]
            if not quote:
                logger.warning("No se pudo obtener cotización para %s.", symbol)
                continue

            price = quote["price"]
            change_24h = quote["change_24h"]
            source = quote["source"]
            logger.info("%s (%s): $%.4f | 24h: %+.2f%% | cond=%s umbral=%s", symbol, source, price, change_24h, condition, threshold)

            matched = False
            reason = ""
            if condition == "above" and threshold is not None and price >= threshold:
                matched = True
                reason = f"{symbol} alcanzó ${price:,.2f} (≥ ${threshold:,.2f})"
            elif condition == "below" and threshold is not None and price <= threshold:
                matched = True
                reason = f"{symbol} bajó a ${price:,.2f} (≤ ${threshold:,.2f})"
            elif condition == "signal":
                pct_limit = threshold if threshold is not None else DEFAULT_SIGNAL_CHANGE_PCT
                if abs(change_24h) >= pct_limit:
                    matched = True
                    reason = f"{symbol} registra {change_24h:+.2f}% en 24h (${price:,.2f})"

            if matched:
                send_push_notification(
                    title=f"₿ Alerta {symbol}",
                    body=f"{reason} · Fuente: {source}",
                    url="./?tab=crypto",
                    tag=f"crypto-{alert_id}",
                    data={"alert_id": alert_id, "symbol": symbol, "price": price},
                )
                supabase.table("crypto_alerts").update(
                    {"last_triggered_at": now.isoformat()}
                ).eq("id", alert_id).execute()
                triggered_count += 1

    logger.info("Alertas crypto evaluadas. Disparadas: %d", triggered_count)
    return 0


if __name__ == "__main__":
    raise SystemExit(evaluate_alerts())
