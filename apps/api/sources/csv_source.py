"""CSV source."""

from __future__ import annotations

import asyncio
import csv
import io
from itertools import islice
from typing import Final

from engine.errors import ParseError
from engine.normalize import MAX_ITEMS, cap_items, from_record
from engine.schema_models import SourceCsvConfig
from engine.source_types import SourceResult
from sources.http import FetchContext, safe_get

DEFAULT_DELIMITER: Final = ","


def _decode(content: bytes) -> str:
    try:
        return content.decode("utf-8-sig")
    except UnicodeDecodeError:
        return content.decode("latin-1")


def parse_csv(text: str, delimiter: str) -> list[dict[str, str | None]]:
    """Parse CSV with a header row. Blank cells become None (missing). Reads at most
    MAX_ITEMS + 1 rows so that truncation can be detected without reading a huge file."""
    reader = csv.DictReader(io.StringIO(text, newline=""), delimiter=delimiter)
    try:
        if not reader.fieldnames:
            raise ParseError("has no header row")
        rows = list(islice(reader, MAX_ITEMS + 1))
    except csv.Error as exc:
        raise ParseError("isn't a valid CSV file") from exc
    return [
        {key: (value if value != "" else None) for key, value in row.items() if key is not None}
        for row in rows
    ]


def _parse(content: bytes, config: SourceCsvConfig) -> SourceResult:
    """CPU-bound: runs in a worker thread so that it cannot freeze the event loop."""
    rows = parse_csv(_decode(content), config.delimiter or DEFAULT_DELIMITER)
    items, truncated = cap_items([from_record(row, config.fields) for row in rows])
    return SourceResult(items=items, truncated=truncated)


async def fetch_csv(config: SourceCsvConfig, ctx: FetchContext) -> SourceResult:
    body = await safe_get(config.url, client=ctx.client, resolver=ctx.resolver, limiter=ctx.limiter)
    return await asyncio.to_thread(_parse, body.content, config)
