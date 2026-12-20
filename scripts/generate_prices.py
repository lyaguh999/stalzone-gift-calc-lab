"""
Generate frontend/auction-prices.json for the static GitHub Pages build.

The site on Pages has no backend, and lunar-zone.ru does not send CORS headers
for foreign origins, so prices are fetched here at build time and shipped as a
static JSON file that the frontend reads from its own origin.

Usage: python scripts/generate_prices.py
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

import auction  # noqa: E402

OUTPUT = ROOT / "frontend" / "auction-prices.json"


def main() -> int:
    payload = auction.gift_prices()
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    configured = [g for g in payload["gifts"] if g["item_id"]]
    priced = [g for g in payload["gifts"] if g["price"] is not None]
    print(f"wrote {OUTPUT.relative_to(ROOT)}")
    print(f"gifts: {len(payload['gifts'])}, with id: {len(configured)}, with price: {len(priced)}")
    for gift in payload["gifts"]:
        price = gift["price"] if gift["price"] is not None else "-"
        print(f"  {gift['name']}: {price} ({gift['status']})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())