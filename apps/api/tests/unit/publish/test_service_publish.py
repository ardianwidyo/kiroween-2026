"""PublishService.publish / open / snapshot_of (a temporary SQLite store, no network)."""

from __future__ import annotations

import asyncio
import copy
import json
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from engine.item import Item
from engine.source_types import SourceResult
from publish.ids import hash_key, is_valid_id
from publish.service import MAX_PIPE_BYTES, PipeTooLarge, PublishRefused, PublishService
from publish.snapshot_cache import SnapshotCache
from publish.store import DuplicateId, SqlStore, make_engine

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "publish"
NOW = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)


class Clock:
    def __init__(self) -> None:
        self.now = NOW

    def __call__(self) -> datetime:
        return self.now


class Harness:
    def __init__(self, store: SqlStore, clock: Clock) -> None:
        self.store = store
        self.clock = clock
        self.fetches = 0
        self.cache = SnapshotCache(clock)
        self.service = PublishService(store, self.cache, self._sources(), None, clock)

    def _sources(self) -> dict[str, Any]:
        async def fetch(_config: Any, _context: Any) -> SourceResult:
            self.fetches += 1
            await asyncio.sleep(0.02)
            return SourceResult([Item(title="one", link="https://example.org/1")])

        return {"source.feed": fetch}


@pytest.fixture
async def harness(tmp_path: Path) -> AsyncIterator[Harness]:
    engine = make_engine({"PHANTOM_DB_PATH": str(tmp_path / "service.db")})
    store = SqlStore(engine)
    await store.create_all()
    yield Harness(store, Clock())
    await engine.dispose()


def _pipe(name: str = "pipe_one_source.json") -> dict[str, Any]:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))  # type: ignore[no-any-return]


async def test_a_valid_pipe_publishes_with_an_id_a_key_and_only_the_digest_stored(
    harness: Harness,
) -> None:
    published = await harness.service.publish(_pipe())

    assert is_valid_id(published.id)
    assert len(published.manage_key) == 32
    assert published.created_at == NOW
    record = await harness.store.get(published.id)
    assert record is not None
    assert record.version == 1
    assert record.key_hash == hash_key(published.manage_key)
    assert record.key_hash != published.manage_key
    assert record.pipe == _pipe()


async def test_a_pipe_that_fails_the_engine_checks_is_refused_with_the_issues(
    harness: Harness,
) -> None:
    broken = _pipe()
    broken["edges"].append({"from": "out", "to": "hn"})  # a loop

    with pytest.raises(PublishRefused) as caught:
        await harness.service.publish(broken)

    assert any(issue["code"] == "cycle" for issue in caught.value.issues)
    assert await harness.store.delete_stale(NOW + timedelta(days=1)) == 0  # nothing was stored


async def test_a_pipe_with_no_source_node_is_refused(harness: Harness) -> None:
    no_source = {
        "schemaVersion": 1,
        "id": "no-source",
        "name": "No source",
        "description": "",
        "nodes": [{"id": "out", "type": "output", "config": {}}],
        "edges": [],
    }

    with pytest.raises(PublishRefused) as caught:
        await harness.service.publish(no_source)

    assert [issue["code"] for issue in caught.value.issues] == ["no_source"]


async def test_a_non_object_document_is_refused(harness: Harness) -> None:
    with pytest.raises(PublishRefused):
        await harness.service.publish([1, 2, 3])  # type: ignore[arg-type]


async def test_a_pipe_above_256_kb_is_too_large(harness: Harness) -> None:
    assert MAX_PIPE_BYTES == 256 * 1024
    huge = _pipe()
    huge["description"] = "x" * (MAX_PIPE_BYTES + 1)

    with pytest.raises(PipeTooLarge):
        await harness.service.publish(huge)


async def test_publishing_the_same_pipe_twice_gives_two_independent_pipes(
    harness: Harness,
) -> None:
    first = await harness.service.publish(_pipe())
    second = await harness.service.publish(_pipe())

    assert first.id != second.id
    assert first.manage_key != second.manage_key
    assert await harness.store.get(first.id) is not None
    assert await harness.store.get(second.id) is not None


async def test_later_changes_to_the_input_do_not_change_the_stored_pipe(
    harness: Harness,
) -> None:
    document = _pipe()
    published = await harness.service.publish(document)

    document["name"] = "Changed afterwards"
    document["nodes"].clear()

    record = await harness.store.get(published.id)
    assert record is not None
    assert record.pipe == _pipe()


async def test_an_id_collision_is_retried_with_a_new_id(
    harness: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    existing = await harness.service.publish(_pipe())
    candidates = iter([existing.id, existing.id, "zzzzzzzzzzzz"])
    monkeypatch.setattr("publish.service.new_pipe_id", lambda: next(candidates))

    published = await harness.service.publish(_pipe())

    assert published.id == "zzzzzzzzzzzz"


async def test_too_many_collisions_give_up_instead_of_looping(
    harness: Harness, monkeypatch: pytest.MonkeyPatch
) -> None:
    existing = await harness.service.publish(_pipe())
    monkeypatch.setattr("publish.service.new_pipe_id", lambda: existing.id)

    with pytest.raises(DuplicateId):
        await harness.service.publish(_pipe())


async def test_open_returns_the_pipe_and_refreshes_last_opened_at_at_most_hourly(
    harness: Harness,
) -> None:
    published = await harness.service.publish(_pipe())

    harness.clock.now = NOW + timedelta(minutes=30)
    record = await harness.service.open(published.id)
    assert record is not None and record.pipe == _pipe()
    unchanged = await harness.store.get(published.id)
    assert unchanged is not None and unchanged.last_opened_at == NOW

    harness.clock.now = NOW + timedelta(hours=2)
    await harness.service.open(published.id)
    refreshed = await harness.store.get(published.id)
    assert refreshed is not None and refreshed.last_opened_at == NOW + timedelta(hours=2)


async def test_open_of_an_unknown_or_malformed_id_is_none(harness: Harness) -> None:
    assert await harness.service.open("zzzzzzzzzzzz") is None
    assert await harness.service.open("../etc/passwd") is None
    assert await harness.service.open("a2b3c4d5e6f7.json") is None


async def test_100_concurrent_snapshots_run_each_source_once(harness: Harness) -> None:
    published = await harness.service.publish(_pipe())
    record = await harness.store.get(published.id)
    assert record is not None

    snapshots = await asyncio.gather(*(harness.service.snapshot_of(record) for _ in range(100)))

    assert harness.fetches == 1
    assert all(s is snapshots[0] for s in snapshots)
    assert snapshots[0].items[0]["title"] == "one"


async def test_publish_does_not_mutate_the_caller_s_document(harness: Harness) -> None:
    document = _pipe()
    before = copy.deepcopy(document)

    await harness.service.publish(document)

    assert document == before
