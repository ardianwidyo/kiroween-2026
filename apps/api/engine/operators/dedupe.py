"""dedupe: drop items whose field value was already seen, keeping the first."""

from __future__ import annotations

import json
from collections.abc import Hashable
from datetime import datetime
from typing import Any

from engine.item import MISSING, Item, get_field
from engine.schema_models import DedupeConfig


def dedupe_key(value: Any) -> Hashable:
    """Text is compared trimmed and case-folded; other values by type and value."""
    if isinstance(value, str):
        return ("s", value.strip().casefold())
    if isinstance(value, bool):
        return ("b", value)
    if isinstance(value, int | float):
        return ("n", float(value))
    if isinstance(value, datetime):
        return ("d", value)
    return ("j", json.dumps(value, sort_keys=True, default=str))


def dedupe_items(items: list[Item], config: DedupeConfig) -> list[Item]:
    seen: set[Hashable] = set()
    kept: list[Item] = []
    for item in items:
        value = get_field(item, config.field)
        if value is MISSING:
            kept.append(item)
            continue
        key = dedupe_key(value)
        if key not in seen:
            seen.add(key)
            kept.append(item)
    return kept
