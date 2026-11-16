"""JSON source."""

from __future__ import annotations

import asyncio
import json

from engine.errors import ParseError
from engine.normalize import ABSENT, cap_items, from_record, lookup_path
from engine.schema_models import SourceJsonConfig
from engine.source_types import SourceResult
from sources.http import FetchContext, safe_get


def _parse(content: bytes, config: SourceJsonConfig) -> SourceResult:
    """CPU-bound: runs in a worker thread so that it cannot freeze the event loop."""
    try:
        document = json.loads(content)
    except (ValueError, RecursionError) as exc:
        raise ParseError("isn't valid JSON") from exc

    records = lookup_path(document, config.itemsPath) if config.itemsPath else document
    if records is ABSENT or not isinstance(records, list):
        where = f"at '{config.itemsPath}'" if config.itemsPath else "at the top level"
        raise ParseError(f"doesn't have a list of items {where}")

    objects = [record for record in records if isinstance(record, dict)]
    items = [from_record(record, config.fields, config.extraPaths) for record in objects]
    items, truncated = cap_items(items)
    warnings = []
    skipped = len(records) - len(objects)
    if skipped:
        warnings.append(f"Skipped {skipped} entries that were not objects")
    return SourceResult(items=items, truncated=truncated, warnings=warnings)


async def fetch_json(config: SourceJsonConfig, ctx: FetchContext) -> SourceResult:
    body = await safe_get(config.url, client=ctx.client, resolver=ctx.resolver, limiter=ctx.limiter)
    return await asyncio.to_thread(_parse, body.content, config)
