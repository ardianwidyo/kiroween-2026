"""Fixes from the security review (specs/004-tombstone-publish/security-review.md)."""

from __future__ import annotations

import logging
from collections.abc import Iterator
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
from fastapi.testclient import TestClient

from publish.snapshot import Snapshot
from publish.snapshot_cache import MAX_ENTRIES, SNAPSHOT_LIFETIME, SnapshotCache
from server.main import create_app
from server.routes_publish import loggable

NOW = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)


class Clock:
    def __init__(self) -> None:
        self.now = NOW

    def __call__(self) -> datetime:
        return self.now


def _snapshot(at: datetime) -> Snapshot:
    return Snapshot({}, at, [], False, [], False)


async def _fill(cache: SnapshotCache, clock: Clock, pipe_id: str) -> None:
    async def produce() -> Snapshot:
        return _snapshot(clock.now)

    await cache.get(pipe_id, 1, produce)


async def test_the_cache_never_holds_more_than_its_cap() -> None:
    clock = Clock()
    cache = SnapshotCache(clock)

    for i in range(MAX_ENTRIES + 25):
        clock.now += timedelta(milliseconds=100)  # all within the 4-minute lifetime
        await _fill(cache, clock, f"pipe{i:08d}")

    assert len(cache._entries) == MAX_ENTRIES  # noqa: SLF001 - the point of the test
    assert "pipe00000000" not in cache._entries  # the oldest went first  # noqa: SLF001
    assert f"pipe{MAX_ENTRIES + 24:08d}" in cache._entries  # noqa: SLF001


async def test_expired_entries_are_removed_when_a_new_one_is_stored() -> None:
    clock = Clock()
    cache = SnapshotCache(clock)
    await _fill(cache, clock, "old00000000")

    clock.now += SNAPSHOT_LIFETIME + timedelta(seconds=1)
    await _fill(cache, clock, "new00000000")

    assert list(cache._entries) == ["new00000000"]  # noqa: SLF001


@pytest.mark.parametrize(
    ("value", "expected"),
    [
        ("a2b3c4d5e6f7", "a2b3c4d5e6f7"),
        ("NOTVALID123", "malformed"),
        ("x\nforged log line", "malformed"),
        ("a" * 5000, "malformed"),
        ("", "malformed"),
    ],
)
def test_only_a_valid_id_is_ever_logged(value: str, expected: str) -> None:
    assert loggable(value) == expected


@pytest.fixture
def client(public_resolver: Any) -> Iterator[TestClient]:
    with TestClient(create_app(resolver=public_resolver)) as c:
        yield c


def test_a_hostile_path_id_never_reaches_the_log(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    with caplog.at_level(logging.INFO, logger="phantom_pipes"):
        client.get("/p/forged%0Aline.json")
        client.delete("/api/published/forged%0Aline", headers={"X-Manage-Key": "k"})

    text = "\n".join(r.getMessage() for r in caplog.records if r.name == "phantom_pipes")
    assert "forged" not in text
    assert "malformed" in text


def test_feeds_carry_nosniff_and_no_referrer(client: TestClient) -> None:
    response = client.get("/p/zzzzzzzzzzzz.json")

    assert response.headers["x-content-type-options"] == "nosniff"
    assert response.headers["referrer-policy"] == "no-referrer"
