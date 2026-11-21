"""Snapshots: one run of a published pipe, shaped for the feeds and the share page."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

from engine.errors import HttpStatus
from engine.item import Item
from engine.source_types import SourceResult
from publish.snapshot import MAX_ITEMS, produce_snapshot

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "publish"
NOW = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)


def _pipe(name: str) -> dict[str, Any]:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))  # type: ignore[no-any-return]


def _items(prefix: str, count: int) -> list[Item]:
    return [
        Item(
            title=f"{prefix} {i}",
            link=f"https://example.org/{prefix}/{i}",
            published=NOW - timedelta(minutes=i),
        )
        for i in range(count)
    ]


def _sources(by_url: dict[str, list[Item] | Exception]) -> dict[str, Any]:
    async def fetch(config: Any, _context: Any) -> SourceResult:
        outcome = by_url[config.url]
        if isinstance(outcome, Exception):
            raise outcome
        return SourceResult(outcome)

    return {"source.feed": fetch}


HN = "https://hnrss.org/frontpage"
ARXIV = "https://rss.arxiv.org/atom/cs.AI"


async def test_a_healthy_run_gives_the_items_and_no_failures() -> None:
    sources = _sources({HN: _items("hn", 3), ARXIV: _items("arxiv", 2)})

    snapshot = await produce_snapshot(_pipe("pipe_two_sources.json"), sources, None, NOW)

    assert len(snapshot.items) == 5
    assert snapshot.truncated is False
    assert snapshot.failed_sources == []
    assert snapshot.all_sources_failed is False
    assert snapshot.produced_at == NOW
    assert set(snapshot.result) >= {"output", "nodes"}
    assert snapshot.items[0].keys() == {"title", "link", "published", "summary", "extra"}


async def test_a_long_output_is_cut_to_100_items_and_says_so() -> None:
    sources = _sources({HN: _items("hn", 150), ARXIV: _items("arxiv", 0)})

    snapshot = await produce_snapshot(_pipe("pipe_two_sources.json"), sources, None, NOW)

    assert MAX_ITEMS == 100
    assert len(snapshot.items) == 100
    assert snapshot.truncated is True


async def test_exactly_100_items_is_not_truncated() -> None:
    sources = _sources({HN: _items("hn", 100), ARXIV: _items("arxiv", 0)})

    snapshot = await produce_snapshot(_pipe("pipe_two_sources.json"), sources, None, NOW)

    assert len(snapshot.items) == 100
    assert snapshot.truncated is False


async def test_a_failed_source_is_listed_and_the_healthy_one_is_kept() -> None:
    sources = _sources({HN: HttpStatus(404), ARXIV: _items("arxiv", 2)})

    snapshot = await produce_snapshot(_pipe("pipe_two_sources.json"), sources, None, NOW)

    assert len(snapshot.items) == 2
    assert [f["nodeId"] for f in snapshot.failed_sources] == ["hn"]
    failure = snapshot.failed_sources[0]
    assert failure["label"] == "Hacker News"
    assert "404" in failure["message"]
    assert snapshot.all_sources_failed is False


async def test_every_source_failing_is_flagged() -> None:
    sources = _sources({HN: HttpStatus(503), ARXIV: HttpStatus(500)})

    snapshot = await produce_snapshot(_pipe("pipe_two_sources.json"), sources, None, NOW)

    assert snapshot.items == []
    assert {f["nodeId"] for f in snapshot.failed_sources} == {"hn", "arxiv"}
    assert snapshot.all_sources_failed is True


async def test_a_healthy_pipe_with_an_empty_output_is_not_a_failure() -> None:
    sources = _sources({HN: [], ARXIV: []})

    snapshot = await produce_snapshot(_pipe("pipe_two_sources.json"), sources, None, NOW)

    assert snapshot.items == []
    assert snapshot.failed_sources == []
    assert snapshot.all_sources_failed is False


async def test_a_single_source_pipe_that_fails_is_all_failed() -> None:
    sources = _sources({HN: HttpStatus(404)})

    snapshot = await produce_snapshot(_pipe("pipe_one_source.json"), sources, None, NOW)

    assert snapshot.all_sources_failed is True
    assert [f["nodeId"] for f in snapshot.failed_sources] == ["hn"]


async def test_the_stored_document_is_not_changed() -> None:
    document = _pipe("pipe_two_sources.json")
    before = json.dumps(document, sort_keys=True)

    await produce_snapshot(document, _sources({HN: _items("hn", 1), ARXIV: []}), None, NOW)

    assert json.dumps(document, sort_keys=True) == before
