from __future__ import annotations

"""
Auction price client for the gift calculator (STALZONE / STALCRAFT auction, RU).

Primary source: https://waypointlab.ru (public JSON API, no auth):
  GET /api/items/<itemId>/summary   cheapest buyout per unit, active lots, week median
  GET /api/items/<itemId>/lots      active lots with per-unit prices

Fallback source: https://lunar-zone.ru/auction (public endpoints, no auth):
  GET /web-api/auction/live/lots?item=<itemId>&region=ru     active lots
  GET /web-api/auction/live/history?item=<itemId>&region=ru  sale history

lunar-zone's public catalog only knows the "huge" gift (j0gv7); the other gifts
are in its login-only "Только у нас" (premium) section and are not returned by
the public endpoints. WaypointLab exposes the same auction for all gifts.

For every category the average per-unit price is reported ("средняя цена
за 1 шт."): the 7-day sales median from WaypointLab (or the recent-sales
median from lunar-zone). The cheapest active lot is kept in "min_price" for
reference. A category may contain several gifts (config "items"): the
variant with the lowest average price becomes the category price and all
variants are returned so the UI can show the breakdown.
"""

import json
import os
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

LUNAR_AUCTION_BASE = "https://lunar-zone.ru/web-api/auction/live"
WAYPOINT_BASE = "https://waypointlab.ru/api/items"
DEFAULT_REGION = "ru"
REQUEST_TIMEOUT = 10.0
CACHE_TTL_SECONDS = 120
USER_AGENT = "StalzoneGiftCalc/1.0 (lab)"
# WaypointLab caps summary.active_lots at 1000 (the real auction has 8000+ lots for j0gv7).
WAYPOINT_LOTS_CAP = 1000

# Path to the gift id config, relative to the repository root.
CONFIG_PATH = Path(
    os.environ.get(
        "AUCTION_CONFIG",
        str(Path(__file__).resolve().parent.parent / "auction-config.json"),
    )
)

# Fallback catalog used when the config file is missing or unreadable.
FALLBACK_CATALOG: list[dict] = [
    {"category": "huge", "name": "Огромный подарок", "item_id": "", "items": [], "note": ""},
    {"category": "large", "name": "Большой подарок", "item_id": "", "items": [], "note": ""},
    {"category": "other", "name": "Остальные подарки", "item_id": "", "items": [], "note": ""},
]


def _parse_items(entry: dict) -> list[dict]:
    """Normalise one gift config entry to a list of {name, item_id} variants."""
    items: list[dict] = []
    raw_items = entry.get("items")
    if isinstance(raw_items, list):
        for sub in raw_items:
            if not isinstance(sub, dict):
                continue
            item_id = str(sub.get("item_id") or "").strip()
            if not item_id:
                continue
            items.append({
                "name": str(sub.get("name") or item_id),
                "item_id": item_id,
            })
    if not items:
        item_id = str(entry.get("item_id") or "").strip()
        if item_id:
            items.append({"name": str(entry.get("name") or item_id), "item_id": item_id})
    return items


def load_config() -> dict:
    """Read auction-config.json, falling back to defaults on any error."""
    config: dict = {"region": DEFAULT_REGION, "history_days": 7, "gifts": FALLBACK_CATALOG}
    try:
        raw = json.loads(CONFIG_PATH.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return config
    if not isinstance(raw, dict):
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
            items = _parse_items(entry)
            parsed.append({
                "category": category,
                "name": str(entry.get("name") or category),
                "item_id": items[0]["item_id"] if items else "",
                "items": items,
                "note": str(entry.get("note") or "").strip(),
            })
        if parsed:
            config["gifts"] = parsed

    return config


_cache: dict[str, tuple[float, object]] = {}


def _fetch_json(url: str, timeout: float = REQUEST_TIMEOUT) -> object | None:
    """GET JSON with a short-lived in-memory cache. Returns None on any error."""
    cached = _cache.get(url)
    if cached is not None:
        ts, payload = cached
        if time.time() - ts < CACHE_TTL_SECONDS:
            return payload
        del _cache[url]

    request = urllib.request.Request(url, headers={
        "Accept": "application/json",
        "User-Agent": USER_AGENT,
    })
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, json.JSONDecodeError, OSError, ValueError):
        return None

    _cache[url] = (time.time(), payload)
    return payload


def _to_int(value: object, default: int = 0) -> int:
    try:
        return int(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default


def _to_float(value: object, default: float = 0.0) -> float:
    try:
        return float(value)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return default


# --- WaypointLab (primary) -------------------------------------------------

def _waypoint_json(item_id: str, suffix: str) -> object | None:
    safe_id = urllib.parse.quote(item_id, safe="")
    return _fetch_json(f"{WAYPOINT_BASE}/{safe_id}/{suffix}")


def _waypoint_lot_unit(lot: dict) -> tuple[float, int, int, bool] | None:
    """
    Return (unit price, lot total, lot size, is_buyout) for a WaypointLab lot.

    buyout_price / start_price are totals for the whole stack; unit_price is
    provided by the API as a fallback. Buyout lots are what you can buy right
    now, so they are preferred over auction-only lots.
    """
    amount = _to_int(lot.get("amount"), 1)
    if amount <= 0:
        amount = 1
    buyout = _to_int(lot.get("buyout_price"))
    if buyout > 0:
        return buyout / amount, buyout, amount, True
    start = _to_int(lot.get("start_price"))
    if start > 0:
        return start / amount, start, amount, False
    unit = _to_float(lot.get("unit_price"))
    if unit > 0:
        return unit, round(unit * amount), amount, False
    return None


def fetch_waypoint_quote(item_id: str) -> dict | None:
    """Average-price quote from WaypointLab, or None when the item is unknown.

    "price" is the average per-unit sale price: the 7-day median (falls back to
    the 1-day median, then to the cheapest active lot if there were no sales).
    "min_price" keeps the cheapest active buyout for reference.
    """
    summary = _waypoint_json(item_id, "summary")
    if not isinstance(summary, dict):
        return None
    if "active_lots" not in summary and "min_buyout" not in summary:
        return None

    active_lots = _to_int(summary.get("active_lots"))
    min_buyout = _to_int(summary.get("min_buyout"))
    week = summary.get("week") if isinstance(summary.get("week"), dict) else {}
    day = summary.get("day") if isinstance(summary.get("day"), dict) else {}

    min_price: int | None = min_buyout if min_buyout > 0 else None

    best: dict | None = None
    lots = _waypoint_json(item_id, "lots")
    if isinstance(lots, list):
        buyout_best: dict | None = None
        other_best: dict | None = None
        for lot in lots:
            if not isinstance(lot, dict):
                continue
            info = _waypoint_lot_unit(lot)
            if info is None:
                continue
            unit, total, amount, is_buyout = info
            candidate = {
                "unit": unit,
                "price": round(unit),
                "lot_total": total,
                "amount": amount,
                "end_time": lot.get("end_time") or lot.get("endTime"),
            }
            if is_buyout:
                if buyout_best is None or candidate["unit"] < buyout_best["unit"]:
                    buyout_best = candidate
            elif unit > 1 and (other_best is None or candidate["unit"] < other_best["unit"]):
                # A 1-rouble starting bid is not a real price.
                other_best = candidate
        best = buyout_best or other_best
        if min_price is None and best is not None:
            min_price = best["price"]

    week_median = _to_int(week.get("median")) or None
    day_median = _to_int(day.get("median")) or None
    week_sales = _to_int(week.get("sales")) or None
    trend_pct = summary.get("trend_pct") if isinstance(summary.get("trend_pct"), (int, float)) else None

    # Average price = 7-day sales median; day median / cheapest lot only as fallback.
    avg_price = week_median or day_median or min_price
    if avg_price is not None:
        avg_price = round(avg_price)

    quote: dict = {
        "price": avg_price,
        "min_price": min_price,
        "price_kind": "avg" if avg_price is not None else None,
        "price_source": "waypointlab" if avg_price is not None else None,
        "lots": active_lots,
        "lots_capped": active_lots >= WAYPOINT_LOTS_CAP,
        "lot_size": best["amount"] if best else None,
        "lot_total": best["lot_total"] if best else None,
        "end_time": best["end_time"] if best else None,
        "week_median": week_median,
        "day_median": day_median,
        "week_sales": week_sales,
        "trend_pct": trend_pct,
        "history_avg": week_median,
        "history_min": None,
        "status": "ok" if avg_price is not None else "no_data",
    }
    return quote


# --- lunar-zone (fallback) -------------------------------------------------

def _lunar_json(path: str, params: dict[str, object]) -> object | None:
    query = urllib.parse.urlencode(params)
    return _fetch_json(f"{LUNAR_AUCTION_BASE}/{path}?{query}")


def _lunar_lot_unit(lot: dict) -> tuple[float, int, int, bool] | None:
    """
    Return (unit price, lot total, lot size, is_buyout) for a lunar-zone lot.

    lunar-zone stores the price for the whole stack. The current price is
    max(currentPrice, startPrice) when there is no buyout price yet (so lots
    with a 1-rouble starting bid but active bidding are not treated as 1 ₽).
    """
    amount = _to_int(lot.get("amount"), 1)
    if amount <= 0:
        amount = 1
    buyout = _to_int(lot.get("buyoutPrice"))
    if buyout > 0:
        return buyout / amount, buyout, amount, True
    total = max(_to_int(lot.get("startPrice")), _to_int(lot.get("currentPrice")))
    if total > 0:
        return total / amount, total, amount, False
    return None


def fetch_cheapest_lot(item_id: str, region: str = DEFAULT_REGION, limit: int = 200) -> dict | None:
    """Cheapest active lot per single item from lunar-zone, or None when there are none."""
    if not item_id:
        return None

    payload = _lunar_json("lots", {"item": item_id, "region": region, "limit": limit, "offset": 0})
    if not isinstance(payload, dict):
        return None

    lots = payload.get("lots")
    if not isinstance(lots, list):
        return None

    buyout_best: dict | None = None
    other_best: dict | None = None
    for lot in lots:
        if not isinstance(lot, dict):
            continue
        info = _lunar_lot_unit(lot)
        if info is None:
            continue
        unit, lot_total, amount, is_buyout = info
        candidate = {
            "unit": unit,
            "price": round(unit),
            "lot_total": lot_total,
            "amount": amount,
            "end_time": lot.get("endTime"),
        }
        if is_buyout:
            if buyout_best is None or candidate["unit"] < buyout_best["unit"]:
                buyout_best = candidate
        elif unit > 1 and (other_best is None or candidate["unit"] < other_best["unit"]):
            other_best = candidate

    chosen = buyout_best or other_best
    if chosen is None:
        return None
    return {
        "price": chosen["price"],
        "lot_total": chosen["lot_total"],
        "amount": chosen["amount"],
        "end_time": chosen["end_time"],
        "total_lots": _to_int(payload.get("total"), len(lots)),
    }


def fetch_history_stats(item_id: str, region: str = DEFAULT_REGION, days: int = 7) -> dict | None:
    """Per-unit median/min/avg from recent lunar-zone sales (used by the fallback)."""
    if not item_id:
        return None

    payload = _lunar_json("history", {"item": item_id, "region": region, "days": days})
    if not isinstance(payload, dict):
        return None

    prices = payload.get("prices")
    if not isinstance(prices, list):
        return None

    units: list[float] = []
    for entry in prices:
        if not isinstance(entry, dict):
            continue
        amount = _to_int(entry.get("amount"))
        total = _to_int(entry.get("price"))
        if amount <= 0 or total <= 0:
            continue
        unit = total / amount
        if unit > 1:  # ignore 1-rouble placeholder trades
            units.append(unit)
    if not units:
        return None

    units.sort()
    mid = len(units) // 2
    median = units[mid] if len(units) % 2 else (units[mid - 1] + units[mid]) / 2
    return {
        "median": round(median),
        "min": round(units[0]),
        "avg": round(sum(units) / len(units)),
    }


def fetch_quote(item_id: str, region: str = DEFAULT_REGION, days: int = 7) -> dict | None:
    """Quote for one gift: WaypointLab first, lunar-zone as fallback."""
    if not item_id:
        return None

    wp_quote = fetch_waypoint_quote(item_id)
    if wp_quote is not None and wp_quote.get("price") is not None:
        return wp_quote

    lot = fetch_cheapest_lot(item_id, region)
    if lot is not None:
        stats = fetch_history_stats(item_id, region, days)
        # Average price = median of recent sales; cheapest lot only as fallback.
        avg_price = stats["median"] if stats else lot["price"]
        return {
            "price": avg_price,
            "min_price": lot["price"],
            "price_kind": "avg" if stats else "min",
            "price_source": "lunar-zone",
            "lots": lot["total_lots"],
            "lots_capped": False,
            "lot_size": lot["amount"],
            "lot_total": lot["lot_total"],
            "end_time": lot["end_time"],
            "week_median": stats["median"] if stats else None,
            "day_median": None,
            "week_sales": None,
            "trend_pct": None,
            "history_avg": stats["avg"] if stats else None,
            "history_min": stats["min"] if stats else None,
            "status": "ok",
        }
    return wp_quote


def gift_prices(region: str | None = None) -> dict:
    """
    Build the price block for the UI.

    For each gift the average per-unit price is reported (7-day sales median).
    For a category with several gifts (e.g. "other": Обычный / Маленький /
    Скромный) the variant with the lowest average price wins, and every
    variant is included in the "variants" list with its own average price.
    """
    config = load_config()
    region = region or config["region"]
    days = config["history_days"]

    gifts: list[dict] = []
    for entry in config["gifts"]:
        key = entry["category"]
        items = entry.get("items") or []
        note = entry.get("note") or None

        variants: list[dict] = []
        for item in items:
            item_id = item["item_id"]
            quote = fetch_quote(item_id, region, days)
            if quote is None:
                variants.append({
                    "name": item["name"],
                    "item_id": item_id,
                    "price": None,
                    "min_price": None,
                    "price_kind": None,
                    "price_source": None,
                    "lots": 0,
                    "lots_capped": False,
                    "lot_size": None,
                    "lot_total": None,
                    "end_time": None,
                    "week_median": None,
                    "day_median": None,
                    "week_sales": None,
                    "trend_pct": None,
                    "history_avg": None,
                    "history_min": None,
                    "status": "no_data",
                })
                continue
            has_price = quote.get("price") is not None
            variants.append({
                "name": item["name"],
                "item_id": item_id,
                "price": quote.get("price"),
                "min_price": quote.get("min_price"),
                "price_kind": quote.get("price_kind"),
                "price_source": quote.get("price_source"),
                "lots": quote.get("lots", 0),
                "lots_capped": bool(quote.get("lots_capped")),
                "lot_size": quote.get("lot_size"),
                "lot_total": quote.get("lot_total"),
                "end_time": quote.get("end_time"),
                "week_median": quote.get("week_median"),
                "day_median": quote.get("day_median"),
                "week_sales": quote.get("week_sales"),
                "trend_pct": quote.get("trend_pct"),
                "history_avg": quote.get("history_avg"),
                "history_min": quote.get("history_min"),
                "status": "ok" if has_price else "no_data",
            })

        priced = [v for v in variants if v.get("price") is not None]
        best = min(priced, key=lambda v: (v["price"], v["item_id"])) if priced else None

        row: dict = {
            "category": key,
            "name": entry["name"],
            "item_id": best["item_id"] if best else (variants[0]["item_id"] if variants else None),
            "price": best["price"] if best else None,
            "min_price": best["min_price"] if best else None,
            "price_kind": best["price_kind"] if best else None,
            "price_source": best["price_source"] if best else None,
            "lot_size": best["lot_size"] if best else None,
            "lot_total": best["lot_total"] if best else None,
            "lots": best["lots"] if best else 0,
            "lots_capped": best["lots_capped"] if best else False,
            "end_time": best["end_time"] if best else None,
            "history_avg": best["history_avg"] if best else None,
            "history_min": best["history_min"] if best else None,
            "week_median": best["week_median"] if best else None,
            "day_median": best["day_median"] if best else None,
            "week_sales": best["week_sales"] if best else None,
            "trend_pct": best["trend_pct"] if best else None,
            "note": note,
            "status": "ok" if best else ("no_data" if variants else "no_id"),
            "variants": variants,
        }
        gifts.append(row)

    return {
        "source": "waypointlab.ru + lunar-zone.ru",
        "region": region,
        "history_days": days,
        "fetched_at": int(time.time()),
        "cache_ttl": CACHE_TTL_SECONDS,
        "gifts": gifts,
    }
