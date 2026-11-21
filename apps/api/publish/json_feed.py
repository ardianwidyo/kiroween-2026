"""The JSON feed of a snapshot (contracts/feeds.md)."""

from __future__ import annotations

from typing import Any

from engine.item import format_utc
from publish.links import web_link
from publish.snapshot import Snapshot


def _safe_item(item: dict[str, Any]) -> dict[str, Any]:
    """A copy of the item whose link is a web address or ``None``."""
    return {**item, "link": web_link(item.get("link"))}


def build_json_feed(
    *, pipe_id: str, name: str, description: str, url: str, snapshot: Snapshot
) -> dict[str, Any]:
    items = [_safe_item(item) for item in snapshot.items]
    return {
        "pipe": {"id": pipe_id, "name": name, "description": description, "url": url},
        "producedAt": format_utc(snapshot.produced_at),
        "itemCount": len(items),
        "truncated": snapshot.truncated,
        "items": items,
        "failedSources": list(snapshot.failed_sources),
    }
