"""RSS and Atom source."""

from __future__ import annotations

import asyncio

import feedparser

from engine.errors import ParseError
from engine.normalize import cap_items, from_feed_entry
from engine.schema_models import SourceFeedConfig
from engine.source_types import SourceResult
from sources.http import FetchContext, safe_get


def _parse(content: bytes) -> SourceResult:
    """CPU-bound: runs in a worker thread so that it cannot freeze the event loop."""
    # Parse bytes only: feedparser must never fetch anything itself.
    parsed = feedparser.parse(content)
    if not parsed.entries and (parsed.bozo or not parsed.version):
        raise ParseError("isn't a valid RSS or Atom feed")

    items, truncated = cap_items([from_feed_entry(entry) for entry in parsed.entries])
    warnings = []
    if parsed.bozo:
        warnings.append(f"Feed was partly malformed; {len(items)} items recovered")
    return SourceResult(items=items, truncated=truncated, warnings=warnings)


async def fetch_feed(config: SourceFeedConfig, ctx: FetchContext) -> SourceResult:
    body = await safe_get(config.url, client=ctx.client, resolver=ctx.resolver, limiter=ctx.limiter)
    return await asyncio.to_thread(_parse, body.content)
