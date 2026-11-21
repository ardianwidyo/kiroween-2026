"""Retention (research R9): a published pipe nobody opened for 90 days is removed.

The store sees every open (at most one write an hour per pipe), so "unused" means "not opened".
The loop only ever logs a count, never ids or pipe text.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime, timedelta
from typing import Final

from publish.store import PublishedStore

logger = logging.getLogger("phantom_pipes")

RETENTION: Final = timedelta(days=90)
INTERVAL: Final = timedelta(hours=1)


def _utc_now() -> datetime:
    return datetime.now(UTC)


async def purge_once(store: PublishedStore, now: datetime) -> int:
    """Remove the pipes last opened more than ``RETENTION`` ago; return how many went."""
    return await store.delete_stale(now - RETENTION)


async def run_retention(
    store: PublishedStore,
    clock: Callable[[], datetime] = _utc_now,
    sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
) -> None:
    """Purge at startup and then every hour, until cancelled. A failure never ends the loop."""
    while True:
        try:
            removed = await purge_once(store, clock())
            logger.info("retention purged %d published pipes", removed)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001 - one bad pass must not stop the next one
            logger.warning("retention pass failed; trying again next time", exc_info=True)
        await sleep(INTERVAL.total_seconds())
