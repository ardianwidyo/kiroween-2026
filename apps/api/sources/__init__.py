"""Source registry: node type -> fetcher."""

from __future__ import annotations

from collections.abc import Mapping

from engine.source_types import SourceFetcher
from sources.csv_source import fetch_csv
from sources.feed import fetch_feed
from sources.json_source import fetch_json

SOURCES: Mapping[str, SourceFetcher] = {
    "source.feed": fetch_feed,
    "source.json": fetch_json,
    "source.csv": fetch_csv,
}
