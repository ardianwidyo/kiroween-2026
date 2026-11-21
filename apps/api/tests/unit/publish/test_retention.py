"""Retention: a published pipe nobody opened for 90 days is removed (research R9)."""

from __future__ import annotations

import asyncio
import json
import logging
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from publish.retention import INTERVAL, RETENTION, purge_once, run_retention
from publish.store import PublishedRecord, SqlStore, StoreUnavailable, make_engine

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "publish"
NOW = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)


def _record(pipe_id: str, opened: datetime) -> PublishedRecord:
    pipe = json.loads((FIXTURES / "pipe_one_source.json").read_text(encoding="utf-8"))
    return PublishedRecord(pipe_id, pipe, "digest", 1, opened, opened, opened)


@pytest.fixture
async def store(tmp_path: Path) -> Any:
    engine = make_engine({"PHANTOM_DB_PATH": str(tmp_path / "retention.db")})
    sql = SqlStore(engine)
    await sql.create_all()
    yield sql
    await engine.dispose()


async def test_the_constants_are_90_days_and_hourly() -> None:
    assert timedelta(days=90) == RETENTION
    assert timedelta(hours=1) == INTERVAL


async def test_purge_once_removes_exactly_the_pipes_older_than_90_days(store: SqlStore) -> None:
    await store.insert(_record("aaaaaaaaaaaa", NOW - timedelta(days=91)))
    await store.insert(_record("bbbbbbbbbbbb", NOW - timedelta(days=89, hours=23)))
    await store.insert(_record("cccccccccccc", NOW - timedelta(days=1)))
    await store.insert(_record("dddddddddddd", NOW - timedelta(days=400)))

    removed = await purge_once(store, NOW)

    assert removed == 2
    assert await store.get("aaaaaaaaaaaa") is None
    assert await store.get("dddddddddddd") is None
    assert await store.get("bbbbbbbbbbbb") is not None
    assert await store.get("cccccccccccc") is not None


async def test_a_pipe_opened_yesterday_survives(store: SqlStore) -> None:
    await store.insert(_record("aaaaaaaaaaaa", NOW - timedelta(days=100)))
    await store.touch("aaaaaaaaaaaa", NOW - timedelta(days=1))

    assert await purge_once(store, NOW) == 0
    assert await store.get("aaaaaaaaaaaa") is not None


class _Stop(Exception):
    """Ends a loop that would otherwise run forever."""


async def test_the_loop_purges_at_startup_then_every_interval_and_logs_only_a_count(
    store: SqlStore, caplog: pytest.LogCaptureFixture
) -> None:
    await store.insert(_record("aaaaaaaaaaaa", NOW - timedelta(days=200)))
    sleeps: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        sleeps.append(seconds)
        if len(sleeps) == 3:
            raise _Stop

    with caplog.at_level(logging.INFO, logger="phantom_pipes"), pytest.raises(_Stop):
        await run_retention(store, clock=lambda: NOW, sleep=fake_sleep)

    assert sleeps == [INTERVAL.total_seconds()] * 3
    lines = [r.getMessage() for r in caplog.records if r.name == "phantom_pipes"]
    assert any("1" in line and "retention" in line for line in lines)
    assert not any("aaaaaaaaaaaa" in line for line in lines)  # a count, never an id


async def test_a_store_error_is_logged_and_the_loop_keeps_running(
    caplog: pytest.LogCaptureFixture,
) -> None:
    class Down:
        calls = 0

        async def delete_stale(self, _before: datetime) -> int:
            Down.calls += 1
            raise StoreUnavailable

    sleeps = 0

    async def fake_sleep(_seconds: float) -> None:
        nonlocal sleeps
        sleeps += 1
        if sleeps == 3:
            raise _Stop

    with caplog.at_level(logging.WARNING, logger="phantom_pipes"), pytest.raises(_Stop):
        await run_retention(Down(), clock=lambda: NOW, sleep=fake_sleep)  # type: ignore[arg-type]

    assert Down.calls == 3
    assert any(r.levelno >= logging.WARNING for r in caplog.records)


async def test_it_stops_cleanly_when_cancelled_on_shutdown(store: SqlStore) -> None:
    task = asyncio.create_task(run_retention(store, clock=lambda: NOW))
    await asyncio.sleep(0.05)  # the startup purge has run; now it waits for the next hour

    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task

    assert task.cancelled()
