import asyncio
import time
from datetime import UTC, datetime

from engine.errors import HttpStatus
from engine.item import Item
from engine.runner import run_pipe
from engine.schema_models import Pipe
from engine.source_types import SourceResult

NOW = datetime(2026, 11, 16, 3, 0, tzinfo=UTC)
GOOD = [Item(title="Good one", link="g1"), Item(title="Good two", link="g2")]


def make_pipe(nodes, edges):
    return Pipe.model_validate(
        {
            "schemaVersion": 1,
            "id": "t",
            "name": "t",
            "nodes": nodes,
            "edges": [{"from": a, "to": b} for a, b in edges],
        }
    )


def source(node_id, url, label=None):
    node = {"id": node_id, "type": "source.feed", "config": {"url": url}}
    if label:
        node["label"] = label
    return node


MERGE_PIPE = make_pipe(
    [
        source("good", "https://ok.test/", "Good Feed"),
        source("bad", "https://bad.test/", "Tech News"),
        {"id": "merge", "type": "merge", "config": {}},
        {"id": "out", "type": "output", "config": {}},
    ],
    [("good", "merge"), ("bad", "merge"), ("merge", "out")],
)


def registry(behaviours):
    async def fetch(config, _context):
        behaviour = behaviours[config.url]
        return await behaviour()

    return {"source.feed": fetch}


async def ok():
    return SourceResult(list(GOOD))


async def run(pipe, behaviours, **kwargs):
    return await run_pipe(pipe, sources=registry(behaviours), context=None, now=NOW, **kwargs)


async def test_http_error_in_one_source_does_not_stop_the_run():
    async def bad():
        raise HttpStatus(503)

    result = await run(MERGE_PIPE, {"https://ok.test/": ok, "https://bad.test/": bad})

    broken = result.nodes["bad"]
    assert broken.status == "error" and broken.count == 0
    assert broken.error.code == "http_status"
    assert broken.error.message == "Source 'Tech News' returned 503 Service Unavailable"
    assert broken.error.hint
    assert result.nodes["good"].status == "success"
    assert result.nodes["merge"].status == "success"
    assert result.nodes["merge"].upstream_errors == ["bad"]
    assert [i.title for i in result.output] == ["Good one", "Good two"]


async def test_unexpected_exception_becomes_a_generic_internal_error():
    async def boom():
        raise RuntimeError("secret detail at C:/srv/app.py")

    result = await run(MERGE_PIPE, {"https://ok.test/": ok, "https://bad.test/": boom})

    error = result.nodes["bad"].error
    assert error.code == "internal"
    assert "secret" not in error.message + error.hint and "app.py" not in error.message
    assert result.nodes["merge"].upstream_errors == ["bad"]


async def test_failed_only_source_propagates_to_every_downstream_node():
    pipe = make_pipe(
        [
            source("src", "https://bad.test/", "Only Source"),
            {
                "id": "flt",
                "type": "filter",
                "config": {"field": "title", "op": "contains", "value": "x"},
            },
            {"id": "srt", "type": "sort", "config": {"field": "title", "direction": "asc"}},
            {"id": "out", "type": "output", "config": {}},
        ],
        [("src", "flt"), ("flt", "srt"), ("srt", "out")],
    )

    async def bad():
        raise HttpStatus(404)

    result = await run(pipe, {"https://bad.test/": bad})

    assert result.output == []
    assert result.nodes["src"].status == "error"
    for node_id in ("flt", "srt", "out"):
        report = result.nodes[node_id]
        assert report.status == "success" and report.count == 0
        assert report.upstream_errors == ["src"]


async def test_source_slower_than_its_timeout_reports_timeout():
    async def hang():
        await asyncio.sleep(30)

    result = await run(
        MERGE_PIPE,
        {"https://ok.test/": ok, "https://bad.test/": hang},
        source_timeout=0.1,
    )

    assert result.nodes["bad"].error.code == "timeout"
    assert result.nodes["bad"].error.message == "Source 'Tech News' took too long to respond"
    assert len(result.output) == 2


async def test_run_deadline_marks_unfinished_sources_as_timed_out():
    async def hang():
        await asyncio.sleep(30)

    started = time.perf_counter()
    result = await run(
        MERGE_PIPE,
        {"https://ok.test/": ok, "https://bad.test/": hang},
        source_timeout=10,
        run_deadline=0.2,
    )

    assert time.perf_counter() - started < 3
    assert result.nodes["bad"].error.code == "timeout"
    assert result.nodes["good"].status == "success"
    assert len(result.output) == 2


async def test_independent_sources_run_concurrently():
    async def slow():
        await asyncio.sleep(0.5)
        return SourceResult(list(GOOD))

    started = time.perf_counter()
    result = await run(MERGE_PIPE, {"https://ok.test/": slow, "https://bad.test/": slow})

    assert time.perf_counter() - started < 0.9
    assert result.nodes["merge"].count == 4


async def test_sources_not_connected_to_the_output_are_never_called():
    calls = []

    async def dangling():
        calls.append("called")
        return SourceResult([])

    pipe = make_pipe(
        [
            source("good", "https://ok.test/"),
            source("dangling", "https://dangling.test/"),
            {"id": "out", "type": "output", "config": {}},
        ],
        [("good", "out")],
    )

    result = await run(pipe, {"https://ok.test/": ok, "https://dangling.test/": dangling})

    assert calls == []
    assert result.nodes["dangling"].status == "skipped"


async def test_sources_with_the_same_settings_are_fetched_only_once():
    calls = []

    async def counted():
        calls.append(1)
        return SourceResult(list(GOOD))

    pipe = make_pipe(
        [
            source("a", "https://ok.test/", "A"),
            source("b", "https://ok.test/", "B"),
            {"id": "merge", "type": "merge", "config": {}},
            {"id": "out", "type": "output", "config": {}},
        ],
        [("a", "merge"), ("b", "merge"), ("merge", "out")],
    )

    result = await run(pipe, {"https://ok.test/": counted})

    assert calls == [1]
    assert result.nodes["a"].count == 2 and result.nodes["b"].count == 2
    assert result.nodes["merge"].count == 4


async def test_a_shared_failure_is_reported_on_each_node_that_used_it():
    async def bad():
        raise HttpStatus(503)

    pipe = make_pipe(
        [
            source("a", "https://bad.test/", "First"),
            source("b", "https://bad.test/", "Second"),
            {"id": "merge", "type": "merge", "config": {}},
            {"id": "out", "type": "output", "config": {}},
        ],
        [("a", "merge"), ("b", "merge"), ("merge", "out")],
    )

    result = await run(pipe, {"https://bad.test/": bad})

    assert result.nodes["a"].error.message == "Source 'First' returned 503 Service Unavailable"
    assert result.nodes["b"].error.message == "Source 'Second' returned 503 Service Unavailable"
    assert result.nodes["merge"].upstream_errors == ["a", "b"]
