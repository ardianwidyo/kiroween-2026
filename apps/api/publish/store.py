"""Where published pipes are kept (research R1).

One code path through SQLAlchemy Core serves both databases: SQLite by default, and
PostgreSQL when ``DATABASE_URL`` is set. Connection problems become ``StoreUnavailable``; the
store never lets a driver message reach a caller.
"""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from dataclasses import dataclass
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Final, Protocol

from sqlalchemy import delete, event, insert, select, text, update
from sqlalchemy.exc import DBAPIError, IntegrityError, InterfaceError, OperationalError
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from publish.tables import metadata, published_pipes

DEFAULT_DB_PATH: Final = "data/phantom.db"
TOUCH_INTERVAL: Final = timedelta(hours=1)


class StoreUnavailable(Exception):
    """The database cannot be reached right now."""


class DuplicateId(Exception):
    """A published pipe with this id already exists."""


@dataclass(frozen=True)
class PublishedRecord:
    id: str
    pipe: dict[str, Any]
    key_hash: str
    version: int
    created_at: datetime
    updated_at: datetime
    last_opened_at: datetime


class PublishedStore(Protocol):
    async def create_all(self) -> None: ...
    async def insert(self, record: PublishedRecord) -> None: ...
    async def get(self, pipe_id: str) -> PublishedRecord | None: ...
    async def update(self, pipe_id: str, pipe: dict[str, Any], now: datetime) -> int | None: ...
    async def touch(self, pipe_id: str, now: datetime) -> None: ...
    async def delete(self, pipe_id: str) -> bool: ...
    async def delete_stale(self, before: datetime) -> int: ...
    async def ping(self) -> None: ...


def make_engine(env: Mapping[str, str]) -> AsyncEngine:
    """PostgreSQL through ``DATABASE_URL``, otherwise a SQLite file at ``PHANTOM_DB_PATH``."""
    url = env.get("DATABASE_URL")
    if url:
        for prefix in ("postgres://", "postgresql://"):
            if url.startswith(prefix):
                url = "postgresql+psycopg://" + url[len(prefix) :]
        return create_async_engine(url, pool_pre_ping=True)

    path = Path(env.get("PHANTOM_DB_PATH") or DEFAULT_DB_PATH)
    path.parent.mkdir(parents=True, exist_ok=True)
    engine = create_async_engine(f"sqlite+aiosqlite:///{path.as_posix()}")

    @event.listens_for(engine.sync_engine, "connect")
    def _use_wal(dbapi_connection: Any, _record: Any) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL")
        cursor.close()

    return engine


def _to_record(row: Any) -> PublishedRecord:
    return PublishedRecord(
        id=row.id,
        pipe=json.loads(row.pipe),
        key_hash=row.key_hash,
        version=row.version,
        created_at=row.created_at,
        updated_at=row.updated_at,
        last_opened_at=row.last_opened_at,
    )


@asynccontextmanager
async def _guard() -> AsyncIterator[None]:
    """Turn connection failures into ``StoreUnavailable``."""
    try:
        yield
    except (OperationalError, InterfaceError, OSError, TimeoutError) as exc:
        raise StoreUnavailable from exc
    except DBAPIError as exc:
        if exc.connection_invalidated:
            raise StoreUnavailable from exc
        raise


class SqlStore:
    def __init__(self, engine: AsyncEngine) -> None:
        self._engine = engine

    async def create_all(self) -> None:
        async with _guard(), self._engine.begin() as connection:
            await connection.run_sync(metadata.create_all)

    async def insert(self, record: PublishedRecord) -> None:
        values = {
            "id": record.id,
            "pipe": json.dumps(record.pipe, ensure_ascii=False),
            "key_hash": record.key_hash,
            "version": record.version,
            "created_at": record.created_at,
            "updated_at": record.updated_at,
            "last_opened_at": record.last_opened_at,
        }
        try:
            async with _guard(), self._engine.begin() as connection:
                await connection.execute(insert(published_pipes).values(**values))
        except IntegrityError as exc:
            raise DuplicateId(record.id) from exc

    async def get(self, pipe_id: str) -> PublishedRecord | None:
        async with _guard(), self._engine.connect() as connection:
            result = await connection.execute(
                select(published_pipes).where(published_pipes.c.id == pipe_id)
            )
            row = result.first()
        return None if row is None else _to_record(row)

    async def update(self, pipe_id: str, pipe: dict[str, Any], now: datetime) -> int | None:
        async with _guard(), self._engine.begin() as connection:
            result = await connection.execute(
                update(published_pipes)
                .where(published_pipes.c.id == pipe_id)
                .values(
                    pipe=json.dumps(pipe, ensure_ascii=False),
                    version=published_pipes.c.version + 1,
                    updated_at=now,
                )
            )
            if result.rowcount == 0:
                return None
            version = await connection.execute(
                select(published_pipes.c.version).where(published_pipes.c.id == pipe_id)
            )
            return int(version.scalar_one())

    async def touch(self, pipe_id: str, now: datetime) -> None:
        """Refresh ``last_opened_at``, but at most once an hour (a read must not be a write)."""
        async with _guard(), self._engine.begin() as connection:
            await connection.execute(
                update(published_pipes)
                .where(published_pipes.c.id == pipe_id)
                .where(published_pipes.c.last_opened_at < now - TOUCH_INTERVAL)
                .values(last_opened_at=now)
            )

    async def delete(self, pipe_id: str) -> bool:
        async with _guard(), self._engine.begin() as connection:
            result = await connection.execute(
                delete(published_pipes).where(published_pipes.c.id == pipe_id)
            )
            return bool(result.rowcount)

    async def delete_stale(self, before: datetime) -> int:
        async with _guard(), self._engine.begin() as connection:
            result = await connection.execute(
                delete(published_pipes).where(published_pipes.c.last_opened_at < before)
            )
            return int(result.rowcount)

    async def ping(self) -> None:
        async with _guard(), self._engine.connect() as connection:
            await connection.execute(text("SELECT 1"))
