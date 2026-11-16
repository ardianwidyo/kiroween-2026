from datetime import UTC, datetime, timedelta

from engine.item import Item
from engine.runner import run_pipe
from engine.schema_models import Pipe
from engine.source_types import SourceResult

NOW = datetime(2026, 11, 16, 3, 0, tzinfo=UTC)


def item(title, link, hours_ago):
    return Item(title=title, link=link, published=NOW - timedelta(hours=hours_ago))


SOURCE_DATA = {
    "https://a.test/": SourceResult(
        [item("AI one", "l1", 5), item("Boring", "l2", 4), item("ai two", "l3", 3)]
    ),
    "https://b.test/": SourceResult(
        [item("Another AI", "l1", 2), item("AI three", "l4", 1), item("AI four", "l5", 6)],
        truncated=True,
        warnings=["Feed was partly malformed"],
    ),
}


async def fake_source(config, _context):
    return SOURCE_DATA[config.url]


def pipe(extra_nodes=(), extra_edges=()):
    nodes = [
        {"id": "a", "type": "source.feed", "label": "A", "config": {"url": "https://a.test/"}},
        {"id": "b", "type": "source.feed", "label": "B", "config": {"url": "https://b.test/"}},
        {"id": "m", "type": "merge", "config": {}},
        {
            "id": "f",
            "type": "filter",
            "config": {"field": "title", "op": "contains", "value": "ai"},
        },
        {"id": "d", "type": "dedupe", "config": {"field": "link"}},
        {"id": "s", "type": "sort", "config": {"field": "published", "direction": "desc"}},
        {"id": "l", "type": "limit", "config": {"count": 3}},
        {"id": "o", "type": "output", "config": {}},
        *extra_nodes,
    ]
    chain = ["a:m", "b:m", "m:f", "f:d", "d:s", "s:l", "l:o", *extra_edges]
    edges = [{"from": e.split(":")[0], "to": e.split(":")[1]} for e in chain]
    return Pipe.model_validate(
        {"schemaVersion": 1, "id": "t", "name": "t", "nodes": nodes, "edges": edges}
    )


async def run(p):
    sources = {"source.feed": fake_source}
    return await run_pipe(p, sources=sources, context=None, now=NOW)


async def test_full_pipe_produces_the_expected_output_and_counts():
    result = await run(pipe())

    # merge -> 6, filter(ai) -> 5 ("Plain" out), dedupe(link) -> 4 ("Another AI" shares l1),
    # sort newest first, limit 3
    assert [i.title for i in result.output] == ["AI three", "ai two", "AI one"]
    counts = {node_id: report.count for node_id, report in result.nodes.items()}
    assert counts == {"a": 3, "b": 3, "m": 6, "f": 5, "d": 4, "s": 4, "l": 3, "o": 3}
    assert all(report.status == "success" for report in result.nodes.values())
    assert result.started_at == NOW
    assert result.duration_ms >= 0


async def test_every_node_has_one_report_with_a_preview_of_at_most_five_items():
    result = await run(pipe())
    assert set(result.nodes) == {"a", "b", "m", "f", "d", "s", "l", "o"}
    merge = result.nodes["m"]
    assert merge.count == 6 and len(merge.preview) == 5
    assert merge.preview == result.nodes["m"].preview[:5]
    assert len(result.nodes["l"].preview) == 3


async def test_truncated_flag_and_warnings_come_from_the_source():
    result = await run(pipe())
    assert result.nodes["b"].truncated is True
    assert result.nodes["b"].warnings == ["Feed was partly malformed"]
    assert result.nodes["a"].truncated is False


async def test_nodes_not_connected_to_the_output_are_skipped():
    dangling = [{"id": "x", "type": "source.feed", "config": {"url": "https://a.test/"}}]
    result = await run(pipe(extra_nodes=dangling))
    assert result.nodes["x"].status == "skipped"
    assert result.nodes["x"].count == 0
