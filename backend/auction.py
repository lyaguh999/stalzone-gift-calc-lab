from __future__ import annotations

"""
Lunar-zone auction client: live gift prices for the calculator.

Data source: https://lunar-zone.ru/auction (public endpoints, no auth required)
  GET /web-api/auction/live/lots?item=<gameId>&region=ru     active lots
  GET /web-api/auction/live/history?item=<gameId>&region=ru  sale history

The API expects the in-game item id (short code like "401j"), not lunar-zone's
internal 12-char vault id. Gift ids are kept in GIFT_CATALOG below so they can be
adjusted without touching the rest of the code.

Only the cheapest single-item variant ("1 зам") is reported per gift category.
"""

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

AUCTION_BASE = "https://lunar-zone.ru/web-api/auction/live"
DEFAULT_REGION = "ru"
REQUEST_TIMEOUT = 8.0
CACHE_TTL_SECONDS = 120
USER_AGENT = "StalzoneGiftCalc/1.0 (lab)"

# Path to the gift id config, relative to the repository root.
CONFIG_PATH = Path(
    os.environ.get(
        "AUCTION_CONFIG",
        str(Path(__file__).resolve().parent.parent / "auction-config.json"),
    )
)

# Fallback catalog used when the config file is missing or unreadable.
FALLBACK_CATALOG: list[dict] = [
    {"category": "huge", "name": "Огромный подарок", "item_id": ""},
    {"category": "large", "name": "Большой подарок", "item_id": ""},
    {"category": "other", "name": "Остальные подарки", "item_id": ""},
]


def load_config() -> dict:
    """Read auction-config.json, falling back to defaults on any error."""
    config: dict = {"region": DEFAULT_REGION, "history_days": 7, "gifts": FALLBACK_CATALOG}
    try:
        raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return config

    if isinstance(raw.get("region"), str) and raw["region"].strip():
        config["region"] = raw["region"].strip()
    if isinstance(raw.get("history_days"), int) and raw["history_days"] > 0:
        config["history_days"] = raw["history_days"]

    gifts = raw.get("gifts")
    if isinstance(gifts, list) and gifts:
        parsed = []
        for entry in gifts:
            if not isinstance(entry, dict):
                continue
            category = str(entry.get("category") or "").strip().lower()
            if not category:
                continue
            parsed.append({
                "category": category,
                "name": str(entry.get("name") or category),
                "item_id": str(entry.get("item_id") or "").strip(),
            })
        if parsed:
            config["gifts"] = parsed

    return config


_cache: dict[str, tuple[float, object]] = {}


def _get_json(path: str, params: dict[str, object]) -> object | None:
    """GET a lunar-zone endpoint with a short-lived in-memory cache."""
    query = urllib.parse.urlencode(params)
    url = f"{AUCTION_BASE}/{path}?{query}"
    cache_key = f"{path}?{query}"

    cached = _cache.get(cache_key)
    if cached is not None:
        ts, payload = cached
        if time.time() - ts < CACHE_TTL_SECONDS:
            return payload
        del _cache[cache_key]

    request = urllib.request.Request(url, headers={
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
    })
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, json.JSONDecodeError, OSError):
        return None

    _cache[cache_key] = (time.time(), payload)
    return payload


def _unit_price(lot: dict) -> int | None:
    """Price for a single unit: buyout when set, otherwise starting price."""
    for field in ("buyoutPrice", "startPrice"):
        try:
            value = int(lot.get(field) or 0)
        except (TypeError, ValueError):
            continue
        if value > 0:
            return value
    return None


def fetch_cheapest_lot(item_id: str, region: str = DEFAULT_REGION, limit: int = 100) -> dict | None:
    """Return the cheapest active lot for one unit, or None when there are no lots."""
    if not item_id:
        return None

    payload = _get_json("lots", {"item": item_id, "region": region, "limit": limit, "offset": 0})
    if not isinstance(payload, dict):
        return None

    lots = payload.get("lots")
    if not isinstance(lots, list):
        return None

    cheapest: dict | None = None
    cheapest_price: int | None = None
    for lot in lots:
        if not isinstance(lot, dict):
            continue
        price = _unit_price(lot)
        if price is None:
            continue
        if cheapest_price is None or price < cheapest_price:
            cheapest_price = price
            cheapest = {
                "price": price,
                "amount": int(lot.get("amount") or 1),
                "end_time": lot.get("endTime"),
            }

    if cheapest is None:
        return None
    cheapest["total_lots"] = int(payload.get("total") or len(lots))
    return cheapest


def fetch_history_prices(item_id: str, region: str = DEFAULT_REGION, days: int = 7) -> list[dict]:
    """Return per-unit prices from recent sales (newest first)."""
    if not item_id:
        return []

    payload = _get_json("history", {"item": item_id, "region": region, "days": days})
    if not isinstance(payload, dict):
        return []

    prices = payload.get("prices")
    if not isinstance(prices, list):
        return []

    result: list[dict] = []
    for entry in prices:
        if not isinstance(entry, dict):
            continue
        try:
            amount = int(entry.get("amount") or 0)
            total = int(entry.get("price") or 0)
        except (TypeError, ValueError):
            continue
        if amount <= 0 or total <= 0:
            continue
        result.append({
            "unit_price": total / amount,
            "amount": amount,
            "time": entry.get("time"),
        })
    return result


def gift_prices(region: str | None = None) -> dict:
    """
    Build the price block for the UI.

    Only the cheapest single-item variant is reported for each gift category,
    as requested: "по 1 шт, дешёвый вариант".
    """
    config = load_config()
    region = region or config["region"]
    days = config["history_days"]

    gifts = []
    for entry in config["gifts"]:
        key = entry["category"]
        item_id = entry["item_id"]
        row: dict = {
            "category": key,
            "name": entry["name"],
            "item_id": item_id or None,
            "price": None,
            "lot_size": None,
            "lots": 0,
            "end_time": None,
            "history_avg": None,
            "history_min": None,
            "status": "ok",
        }

        if not item_id:
            row["status"] = "no_id"
            gifts.append(row)
            continue

        lot = fetch_cheapest_lot(item_id, region)
        if lot is not None:
            row["price"] = lot["price"]
            row["lot_size"] = lot["amount"]
            row["lots"] = lot["total_lots"]
            row["end_time"] = lot["end_time"]

        history = fetch_history_prices(item_id, region, days=days)
        if history:
            row["history_avg"] = round(sum(h["unit_price"] for h in history) / len(history))
            row["history_min"] = round(min(h["unit_price"] for h in history))

        if row["price"] is None and row["history_avg"] is None:
            row["status"] = "no_data"

        gifts.append(row)

    return {
        "source": "lunar-zone.ru",
        "region": region,
        "history_days": days,
        "fetched_at": int(time.time()),
        "cache_ttl": CACHE_TTL_SECONDS,
        "gifts": gifts,
    }