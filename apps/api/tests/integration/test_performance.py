"""Coarse speed checks: catch accidental quadratic behaviour, not micro-optimizations."""

import asyncio
import json
import time
from datetime import UTC, datetime, timedelta

import pytest

from engine.item import Item
from engine.operators import OPERATORS
from engine.runner import run_pipe
from engine.schema_models import Pipe
from engine.source_types import RunContext, SourceResult
from engine.validate import REPO_ROOT

NOW = datetime(2026, 11, 16, 3, 0, tzinfo=UTC)
ITEM_COUNT = 2000
# RE2 (kept for ReDoS safety) costs ~28 us per search, so the regex filter takes ~55 ms for
# 2000 items. The budget leaves 4x headroom and still catches quadratic behaviour.
OPERATOR_BUDGET_SECONDS = 0.25
EXAMPLE_BUDGET_SECONDS = 1.0

ITEMS = [
    Item(
        title=f"Story {i % 700} about AI",
        link=f"https://x.test/{i % 900}",
        published=NOW - timedelta(minutes=i),
        extra={"mag": str(i % 97), "place": "Alaska" if i % 3 else "Chile"},
    )
    for i in range(ITEM_COUNT)
]

CONFIGS = {
    "filter": {"field": "title", "op": "regex", "value": r"\b(AI|LLM)\b"},
    "sort": {"field": "mag", "direction": "desc"},
    "dedupe": {"field": "link"},
    "limit": {"count": 10},
    "map": {"ops": [{"rename": {"from": "mag", "to": "magnitude"}}]},
    "merge": {},
    "output": {},
}


def typed_config(node_type: str):
    """Build the typed config the operator expects, via a one-node pipe document."""
    node_config = CONFIGS[node_type]
    source = {"id": "s", "type": "source.feed", "config": {"url": "https://x.test/"}}
    node = {"id": "n", "type": node_type, "config": node_config}
    pipe = Pipe.model_validate(
        {
            "schemaVersion": 1,
            "id": "p",
            "name": "p",
            "nodes": [source, node],
            "edges": [],
        }
    )
    return pipe.nodes[1].config


@pytest.mark.parametrize("node_type", sorted(OPERATORS))
def test_each_operator_handles_2000_items_quickly(node_type):
    config = typed_config(node_type)
    inputs = [ITEMS, ITEMS] if node_type == "merge" else [ITEMS]
    started = time.perf_counter()
    OPERATORS[node_type](inputs, config, RunContext(now=NOW))
    assert time.perf_counter() - started < OPERATOR_BUDGET_SECONDS


EXAMPLES = sorted((REPO_ROOT / "packages" / "pipe-schema" / "examples").glob("*.json"))


@pytest.mark.parametrize("path", EXAMPLES, ids=lambda p: p.stem)
def test_each_example_runs_quickly_with_mocked_sources(path):
    pipe = Pipe.model_validate(json.loads(path.read_text(encoding="utf-8")))

    async def instant(_config, _context):
        return SourceResult(list(ITEMS[:500]))

    sources = {key: instant for key in ("source.feed", "source.json", "source.csv")}
    started = time.perf_counter()
    result = asyncio.run(run_pipe(pipe, sources=sources, context=None, now=NOW))
    assert time.perf_counter() - started < EXAMPLE_BUDGET_SECONDS
    assert all(report.status == "success" for report in result.nodes.values())
