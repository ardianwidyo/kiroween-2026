"""Build the publish dependencies once, at server startup.

Fails fast: a store that cannot be reached stops the server with a clear message instead of
failing in front of a visitor.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any

from sqlalchemy.ext.asyncio import AsyncEngine

from engine.source_types import SourceFetcher
from publish.service import PublishService
from publish.snapshot_cache import SnapshotCache
from publish.store import PublishedStore, SqlStore, StoreUnavailable, make_engine

STORE_DOWN = "The publish store could not be reached. Check DATABASE_URL or PHANTOM_DB_PATH."


@dataclass(frozen=True)
class PublishDeps:
    engine: AsyncEngine
    store: PublishedStore
    cache: SnapshotCache
    sources: Mapping[str, SourceFetcher]
    context: Any  # the guarded fetch context the engine's sources use
    public_url: str  # PHANTOM_PUBLIC_URL without a trailing slash, or "" to use the request's
    service: PublishService


async def build_publish(
    env: Mapping[str, str], sources: Mapping[str, SourceFetcher], context: Any
) -> PublishDeps:
    engine = make_engine(env)
    store = SqlStore(engine)
    try:
        await store.create_all()
    except StoreUnavailable as exc:
        await engine.dispose()
        raise RuntimeError(STORE_DOWN) from exc
    cache = SnapshotCache()
    return PublishDeps(
        engine=engine,
        store=store,
        cache=cache,
        sources=sources,
        context=context,
        public_url=env.get("PHANTOM_PUBLIC_URL", "").rstrip("/"),
        service=PublishService(store, cache, sources, context),
    )
