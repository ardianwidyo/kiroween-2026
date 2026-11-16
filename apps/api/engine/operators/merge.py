"""merge: concatenate the items of several inputs, in input order."""

from __future__ import annotations

from engine.item import Item


def merge_items(inputs: list[list[Item]]) -> list[Item]:
    return [item for items in inputs for item in items]
