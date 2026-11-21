"""Published pipes survive a restart on PostgreSQL. Opt in: ``-m live`` with ``DATABASE_URL_TEST``.

The store contract itself (tests/contract/test_store_contract.py) also runs against this
database when ``DATABASE_URL_TEST`` is set; this test adds the restart.
"""

from __future__ import annotations

import os
from datetime import UTC, datetime
from typing import Any

import pytest

from publish.ids import new_pipe_id
from publish.store import PublishedRecord, SqlStore, make_engine

pytestmark = [
    pytest.mark.live,
    pytest.mark.skipif(not os.environ.get("DATABASE_URL_TEST"), reason="DATABASE_URL_TEST not set"),
]

NOW = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)
PIPE: dict[str, Any] = {
    "schemaVersion": 1,
    "id": "survivor",
    "name": "Survivor ✓",
    "description": "Kept across a restart",
    "nodes": [{"id": "out", "type": "output", "config": {}}],
    "edges": [],
}


async def test_a_published_pipe_is_still_there_after_a_restart() -> None:
    env = {"DATABASE_URL": os.environ["DATABASE_URL_TEST"]}
    pipe_id = new_pipe_id()

    first_engine = make_engine(env)
    first = SqlStore(first_engine)
    await first.create_all()
    await first.insert(PublishedRecord(pipe_id, PIPE, "digest", 1, NOW, NOW, NOW))
    await first_engine.dispose()  # the "restart": every connection of the first process is gone

    second_engine = make_engine(env)
    try:
        second = SqlStore(second_engine)
        await second.create_all()  # idempotent on start-up
        record = await second.get(pipe_id)

        assert record is not None
        assert record.pipe == PIPE
        assert record.key_hash == "digest"
        assert record.created_at == NOW
    finally:
        await SqlStore(second_engine).delete(pipe_id)
        await second_engine.dispose()
