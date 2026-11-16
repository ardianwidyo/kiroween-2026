"""map: rename, copy, set or remove fields on every item."""

from __future__ import annotations

from engine.item import MISSING, Item, get_field, with_field, without_field
from engine.schema_models import CopyOp, MapConfig, RemoveOp, RenameOp, SetOp

MapOperation = RenameOp | CopyOp | SetOp | RemoveOp


def _apply(item: Item, op: MapOperation) -> Item:
    if isinstance(op, RenameOp):
        source, target = op.rename.from_, op.rename.to
        value = get_field(item, source)
        if source == target or value is MISSING:
            return item
        return with_field(without_field(item, source), target, value)
    if isinstance(op, CopyOp):
        value = get_field(item, op.copy_.from_)
        return item if value is MISSING else with_field(item, op.copy_.to, value)
    if isinstance(op, SetOp):
        return with_field(item, op.set.field, op.set.value)
    return without_field(item, op.remove.field)


def map_items(items: list[Item], config: MapConfig) -> list[Item]:
    result: list[Item] = []
    for item in items:
        current = item
        for op in config.ops:
            current = _apply(current, op)
        result.append(current)
    return result
