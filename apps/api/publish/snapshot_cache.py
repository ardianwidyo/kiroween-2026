"""The snapshot cache (research R4): one run for many readers.

* A snapshot is reused for 4 minutes. The feeds add 1 minute of HTTP caching, so no reader holds
  a result older than the 5-minute freshness window.
* Readers that arrive while a run is going on wait for that one run (single-flight).
* At most 4 uncached runs go on at once, whatever the pipes.
* A run that fails is never cached, and the failure reaches every waiting reader.
* Expired entries are removed when a new one is stored, and at most MAX_ENTRIES are kept (the
  oldest go first), so many distinct pipes cannot grow the memory without bound.

It lives in memory in one process, so with several instances each keeps its own copy.
"""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Final

from publish.snapshot import Snapshot

SNAPSHOT_LIFETIME: Final = timedelta(minutes=4)
MAX_CONCURRENT_PRODUCTIONS: Final = 4
MAX_ENTRIES: Final = 500

Producer = Callable[[], Awaitable[Snapshot]]


def _utc_now() -> datetime:
    return datetime.now(UTC)


class SnapshotCache:
    def __init__(self, clock: Callable[[], datetime] = _utc_now) -> None:
        self._clock = clock
        self._entries: dict[str, tuple[int, Snapshot]] = {}
        self._inflight: dict[tuple[str, int], asyncio.Task[Snapshot]] = {}
        self._gate = asyncio.Semaphore(MAX_CONCURRENT_PRODUCTIONS)

    async def get(self, pipe_id: str, version: int, producer: Producer) -> Snapshot:
        entry = self._entries.get(pipe_id)
        fresh = entry is not None and self._clock() - entry[1].produced_at < SNAPSHOT_LIFETIME
        if entry is not None and entry[0] == version and fresh:
            return entry[1]

        key = (pipe_id, version)
        task = self._inflight.get(key)
        if task is None:
            task = asyncio.create_task(self._produce(key, producer))
            self._inflight[key] = task
        # Shielded, so that a reader that gives up does not cancel the run the others wait for.
        return await asyncio.shield(task)

    async def _produce(self, key: tuple[str, int], producer: Producer) -> Snapshot:
        try:
            async with self._gate:
                snapshot = await producer()
            # Not stored when the pipe was dropped (updated or unpublished) while it ran.
            if self._inflight.get(key) is asyncio.current_task():
                self._entries[key[0]] = (key[1], snapshot)
                self._evict()
            return snapshot
        finally:
            if self._inflight.get(key) is asyncio.current_task():
                del self._inflight[key]

    def _evict(self) -> None:
        now = self._clock()
        for pipe_id in [
            pid for pid, (_, s) in self._entries.items() if now - s.produced_at >= SNAPSHOT_LIFETIME
        ]:
            del self._entries[pipe_id]
        excess = len(self._entries) - MAX_ENTRIES
        if excess > 0:
            oldest = sorted(self._entries, key=lambda pid: self._entries[pid][1].produced_at)
            for pipe_id in oldest[:excess]:
                del self._entries[pipe_id]

    def drop(self, pipe_id: str) -> None:
        """Forget a pipe's snapshot, and make any run still going on for it uncached."""
        self._entries.pop(pipe_id, None)
        for key in [k for k in self._inflight if k[0] == pipe_id]:
            del self._inflight[key]
