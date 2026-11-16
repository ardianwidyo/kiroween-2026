"""sort: order items by one field; items missing the field go last."""

from __future__ import annotations

from engine.item import MISSING, Item, get_field, sort_key
from engine.schema_models import Direction, SortConfig


def sort_items(items: list[Item], config: SortConfig) -> list[Item]:
    present: list[tuple[tuple[int, object], Item]] = []
    missing: list[Item] = []
    for item in items:
        value = get_field(item, config.field)
        if value is MISSING:
            missing.append(item)
        else:
            present.append((sort_key(value), item))
    # sorted() is stable in both directions, so equal keys keep their input order.
    present.sort(key=lambda pair: pair[0], reverse=config.direction == Direction.desc)
    return [item for _, item in present] + missing
