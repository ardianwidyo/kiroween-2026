"""Operator registry: node type -> function with a uniform signature."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from typing import Any

from engine.item import Item
from engine.operators.dedupe import dedupe_items
from engine.operators.filter import filter_items
from engine.operators.limit import limit_items
from engine.operators.map import map_items
from engine.operators.merge import merge_items
from engine.operators.sort import sort_items
from engine.source_types import RunContext

Operator = Callable[[list[list[Item]], Any, RunContext], list[Item]]


def _output(inputs: list[list[Item]], _config: Any, _ctx: RunContext) -> list[Item]:
    return list(inputs[0])


OPERATORS: Mapping[str, Operator] = {
    "filter": lambda inputs, config, ctx: filter_items(inputs[0], config, now=ctx.now),
    "sort": lambda inputs, config, _ctx: sort_items(inputs[0], config),
    "dedupe": lambda inputs, config, _ctx: dedupe_items(inputs[0], config),
    "limit": lambda inputs, config, _ctx: limit_items(inputs[0], config),
    "map": lambda inputs, config, _ctx: map_items(inputs[0], config),
    "merge": lambda inputs, _config, _ctx: merge_items(inputs),
    "output": _output,
}
