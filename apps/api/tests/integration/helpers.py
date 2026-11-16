"""Builders shared by the API integration tests."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

NOW = datetime(2026, 11, 16, 3, 0, tzinfo=UTC)


def inline_pipe(url: str = "https://news.example.org/rss", **overrides: Any) -> dict[str, Any]:
    """RSS source -> filter(contains "AI") -> sort(newest first) -> limit 10 -> output."""
    pipe: dict[str, Any] = {
        "schemaVersion": 1,
        "id": "inline-test",
        "name": "Inline test",
        "description": "",
        "nodes": [
            {"id": "hn", "type": "source.feed", "label": "Tech News", "config": {"url": url}},
            {
                "id": "ai",
                "type": "filter",
                "config": {"field": "title", "op": "contains", "value": "AI"},
            },
            {"id": "newest", "type": "sort", "config": {"field": "published", "direction": "desc"}},
            {"id": "top", "type": "limit", "config": {"count": 10}},
            {"id": "out", "type": "output", "config": {}},
        ],
        "edges": [
            {"from": "hn", "to": "ai"},
            {"from": "ai", "to": "newest"},
            {"from": "newest", "to": "top"},
            {"from": "top", "to": "out"},
        ],
    }
    pipe.update(overrides)
    return pipe
