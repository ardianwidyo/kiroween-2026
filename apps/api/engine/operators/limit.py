"""limit: keep the first N items."""

from __future__ import annotations

from engine.item import Item
from engine.schema_models import LimitConfig


def limit_items(items: list[Item], config: LimitConfig) -> list[Item]:
    return list(items[: config.count])
