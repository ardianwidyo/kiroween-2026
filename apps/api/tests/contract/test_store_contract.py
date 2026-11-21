"""The published-pipe store contract. SQLite always; PostgreSQL when DATABASE_URL_TEST is set."""

from __future__ import annotations

import os
from collections.abc import AsyncIterator
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest
from sqlalchemy.ext.asyncio import create_async_engine

from publish.ids import new_pipe_id
from publish.store import (
    DuplicateId,
    PublishedRecord,
    SqlStore,
    StoreUnavailable,
    make_engine,
)

NOW = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)
PIPE: dict[str, Any] = {
    "schemaVersion": 1,
    "id": "demo",
    "name": "Demo",
    "description": 'Naïve ünïcode and "quotes" and \n newlines',
    "nodes": [{"id": "out", "type": "output", "config": {}}],
    "edges": [],
}

POSTGRES = os.environ.get("DATABASE_URL_TEST")


@pytest.fixture(
    params=[
        "sqlite",
        pytest.param(
            "postgres",
            marks=pytest.mark.skipif(POSTGRES is None, reason="DATABASE_URL_TEST is not set"),
        ),
    ]
)
async def store(request: pytest.FixtureRequest, tmp_path: Path) -> AsyncIterator[SqlStore]:
    if request.param == "sqlite":
        engine = make_engine({"PHANTOM_DB_PATH": str(tmp_path / "test.db")})
    else:
        engine = make_engine({"DATABASE_URL": POSTGRES or ""})
    sql_store = SqlStore(engine)
    await sql_store.create_all()
    yield sql_store
    await engine.dispose()


def _record(pipe_id: str | None = None, **over: Any) -> PublishedRecord:
    base: dict[str, Any] = {
        "id": pipe_id or new_pipe_id(),
        "pipe": PIPE,
        "key_hash": "a" * 64,
        "version": 1,
        "created_at": NOW,
        "updated_at": NOW,
        "last_opened_at": NOW,
    }
    return PublishedRecord(**{**base, **over})


async def test_insert_then_get_round_trips_everything(store: SqlStore) -> None:
    record = _record()
    await store.insert(record)

    assert await store.get(record.id) == record


async def test_an_unknown_id_gives_none(store: SqlStore) -> None:
    assert await store.get("zzzzzzzzzzzz") is None


async def test_inserting_an_existing_id_raises(store: SqlStore) -> None:
    record = _record()
    await store.insert(record)

    with pytest.raises(DuplicateId):
        await store.insert(record)


async def test_update_replaces_the_pipe_bumps_the_version_and_touches_nothing_else(
    store: SqlStore,
) -> None:
    mine, other = _record(), _record()
    await store.insert(mine)
    await store.insert(other)
    later = NOW + timedelta(minutes=5)
    new_pipe = {**PIPE, "name": "Renamed"}

    version = await store.update(mine.id, new_pipe, later)

    assert version == 2
    updated = await store.get(mine.id)
    assert updated is not None
    assert updated.pipe == new_pipe
    assert (updated.version, updated.updated_at, updated.created_at) == (2, later, NOW)
    assert updated.key_hash == mine.key_hash
    assert await store.get(other.id) == other


async def test_update_of_an_unknown_id_gives_none(store: SqlStore) -> None:
    assert await store.update("zzzzzzzzzzzz", PIPE, NOW) is None


async def test_touch_only_refreshes_a_value_more_than_an_hour_old(store: SqlStore) -> None:
    record = _record()
    await store.insert(record)

    await store.touch(record.id, NOW + timedelta(minutes=59))
    fresh = await store.get(record.id)
    assert fresh is not None and fresh.last_opened_at == NOW

    await store.touch(record.id, NOW + timedelta(minutes=61))
    refreshed = await store.get(record.id)
    assert refreshed is not None and refreshed.last_opened_at == NOW + timedelta(minutes=61)


async def test_delete_is_true_once_then_false(store: SqlStore) -> None:
    record = _record()
    await store.insert(record)

    assert await store.delete(record.id) is True
    assert await store.delete(record.id) is False
    assert await store.get(record.id) is None


async def test_delete_stale_removes_exactly_the_older_rows(store: SqlStore) -> None:
    old = _record(last_opened_at=NOW - timedelta(days=91))
    edge = _record(last_opened_at=NOW - timedelta(days=89))
    new = _record(last_opened_at=NOW)
    for record in (old, edge, new):
        await store.insert(record)

    removed = await store.delete_stale(NOW - timedelta(days=90))

    assert removed == 1
    assert await store.get(old.id) is None
    assert await store.get(edge.id) is not None
    assert await store.get(new.id) is not None


async def test_create_all_twice_is_harmless(store: SqlStore) -> None:
    record = _record()
    await store.insert(record)

    await store.create_all()

    assert await store.get(record.id) == record


async def test_ping_succeeds_on_a_working_store(store: SqlStore) -> None:
    await store.ping()


async def test_an_unreachable_store_raises_store_unavailable(tmp_path: Path) -> None:
    missing = tmp_path / "no-such-folder" / "db.sqlite"
    engine = create_async_engine(f"sqlite+aiosqlite:///{missing.as_posix()}")
    broken = SqlStore(engine)

    try:
        with pytest.raises(StoreUnavailable):
            await broken.get("a2b3c4d5e6f7")
        with pytest.raises(StoreUnavailable):
            await broken.insert(_record())
    finally:
        await engine.dispose()


def test_a_postgres_url_is_rewritten_for_the_psycopg_driver() -> None:
    engine = make_engine({"DATABASE_URL": "postgres://user:pw@localhost:5432/db"})

    assert engine.url.drivername == "postgresql+psycopg"
    assert engine.url.host == "localhost"


def test_sqlite_is_the_default_and_its_folder_is_created(tmp_path: Path) -> None:
    target = tmp_path / "nested" / "phantom.db"

    engine = make_engine({"PHANTOM_DB_PATH": str(target)})

    assert engine.url.drivername == "sqlite+aiosqlite"
    assert target.parent.is_dir()
