"""The snapshot cache: one run for many readers, 4 minutes of reuse, a cap on uncached runs."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from publish.snapshot import Snapshot
from publish.snapshot_cache import (
    MAX_CONCURRENT_PRODUCTIONS,
    SNAPSHOT_LIFETIME,
    SnapshotCache,
)


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


def _snapshot(clock: Clock) -> Snapshot:
    return Snapshot(
        result={},
        produced_at=clock.now,
        items=[],
        truncated=False,
        failed_sources=[],
        all_sources_failed=False,
    )


class Producer:
    def __init__(self, clock: Clock, delay: float = 0.0) -> None:
        self.clock = clock
        self.delay = delay
        self.calls = 0
        self.running = 0
        self.max_running = 0

    async def __call__(self) -> Snapshot:
        self.calls += 1
        self.running += 1
        self.max_running = max(self.max_running, self.running)
        try:
            await asyncio.sleep(self.delay)
            return _snapshot(self.clock)
        finally:
            self.running -= 1


async def test_100_concurrent_readers_cause_one_production() -> None:
    clock = Clock()
    cache = SnapshotCache(clock)
    producer = Producer(clock, delay=0.05)

    results = await asyncio.gather(*(cache.get("a", 1, producer) for _ in range(100)))

    assert producer.calls == 1
    assert all(result is results[0] for result in results)


async def test_the_lifetime_is_four_minutes() -> None:
    assert timedelta(minutes=4) == SNAPSHOT_LIFETIME
    clock = Clock()
    cache = SnapshotCache(clock)
    producer = Producer(clock)
    await cache.get("a", 1, producer)

    clock.now += timedelta(minutes=3, seconds=59)
    await cache.get("a", 1, producer)
    assert producer.calls == 1

    clock.now += timedelta(seconds=2)
    await cache.get("a", 1, producer)
    assert producer.calls == 2


async def test_drop_forces_a_new_production() -> None:
    clock = Clock()
    cache = SnapshotCache(clock)
    producer = Producer(clock)
    await cache.get("a", 1, producer)

    cache.drop("a")
    await cache.get("a", 1, producer)

    assert producer.calls == 2


async def test_a_new_version_forces_a_new_production() -> None:
    clock = Clock()
    cache = SnapshotCache(clock)
    producer = Producer(clock)
    await cache.get("a", 1, producer)

    await cache.get("a", 2, producer)

    assert producer.calls == 2


async def test_drop_only_removes_that_pipe() -> None:
    clock = Clock()
    cache = SnapshotCache(clock)
    producer = Producer(clock)
    await cache.get("a", 1, producer)
    await cache.get("b", 1, producer)

    cache.drop("a")
    await cache.get("b", 1, producer)

    assert producer.calls == 2


async def test_at_most_four_productions_run_at_once() -> None:
    assert MAX_CONCURRENT_PRODUCTIONS == 4
    clock = Clock()
    cache = SnapshotCache(clock)
    producer = Producer(clock, delay=0.05)

    await asyncio.gather(*(cache.get(f"pipe{i}", 1, producer) for i in range(20)))

    assert producer.calls == 20
    assert producer.max_running <= 4


async def test_a_failed_production_reaches_every_waiter_and_is_not_cached() -> None:
    clock = Clock()
    cache = SnapshotCache(clock)
    attempts = 0

    async def flaky() -> Snapshot:
        nonlocal attempts
        attempts += 1
        await asyncio.sleep(0.02)
        if attempts == 1:
            raise RuntimeError("boom")
        return _snapshot(clock)

    outcomes: list[Any] = await asyncio.gather(
        *(cache.get("a", 1, flaky) for _ in range(5)), return_exceptions=True
    )

    assert all(isinstance(o, RuntimeError) for o in outcomes)
    assert attempts == 1

    again = await cache.get("a", 1, flaky)

    assert isinstance(again, Snapshot)
    assert attempts == 2


async def test_a_cancelled_reader_does_not_cancel_the_shared_production() -> None:
    clock = Clock()
    cache = SnapshotCache(clock)
    producer = Producer(clock, delay=0.1)

    first = asyncio.create_task(cache.get("a", 1, producer))
    second = asyncio.create_task(cache.get("a", 1, producer))
    await asyncio.sleep(0.01)
    first.cancel()

    snapshot = await second

    assert isinstance(snapshot, Snapshot)
    with pytest.raises(asyncio.CancelledError):
        await first
    assert producer.calls == 1
