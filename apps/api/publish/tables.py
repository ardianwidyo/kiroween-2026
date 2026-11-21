"""The `published_pipes` table (data-model.md).

Only the pipe definition is stored: no results, no visitor data and no secrets (FR-028,
FR-029). The manage key is kept only as a SHA-256 digest.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from sqlalchemy import Column, DateTime, Index, Integer, MetaData, Table, Text
from sqlalchemy.engine import Dialect
from sqlalchemy.types import TypeDecorator

metadata = MetaData()


class UtcDateTime(TypeDecorator[datetime]):
    """A timestamp that is always stored as UTC and always read back as UTC.

    SQLite drops the time zone, so values are converted on the way in and tagged as UTC on the
    way out. That makes the two supported databases behave the same.
    """

    impl = DateTime(timezone=True)
    cache_ok = True

    def process_bind_param(self, value: datetime | None, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        if value.tzinfo is None:
            raise ValueError("timestamps must carry a time zone")
        return value.astimezone(UTC)

    def process_result_value(self, value: Any, dialect: Dialect) -> datetime | None:
        if value is None:
            return None
        stamp: datetime = value
        return stamp.replace(tzinfo=UTC) if stamp.tzinfo is None else stamp.astimezone(UTC)


published_pipes = Table(
    "published_pipes",
    metadata,
    Column("id", Text, primary_key=True),  # matches ^[a-z2-7]{12}$ (checked before any query)
    Column("pipe", Text, nullable=False),  # the pipe document as JSON, at most 256 KB
    Column("key_hash", Text, nullable=False),  # hex SHA-256 of the manage key, never the key
    Column("version", Integer, nullable=False),  # starts at 1, +1 on each Update
    Column("created_at", UtcDateTime, nullable=False),
    Column("updated_at", UtcDateTime, nullable=False),
    Column("last_opened_at", UtcDateTime, nullable=False),
    Index("ix_published_pipes_last_opened_at", "last_opened_at"),
)
