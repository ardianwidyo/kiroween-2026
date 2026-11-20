"""The JSON feed of a snapshot (contracts/feeds.md)."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from typing import Any

from publish.json_feed import build_json_feed
from publish.snapshot import Snapshot

PRODUCED = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)
PAGE = "https://example.org/p/a2b3c4d5e6f7"


def _snapshot(items: list[dict[str, Any]], **overrides: Any) -> Snapshot:
    fields: dict[str, Any] = {
        "result": {},
        "produced_at": PRODUCED,
        "items": items,
        "truncated": False,
        "failed_sources": [],
        "all_sources_failed": False,
    }
    return Snapshot(**{**fields, **overrides})


def _feed(snapshot: Snapshot) -> dict[str, Any]:
    return build_json_feed(
        pipe_id="a2b3c4d5e6f7",
        name="AI Tech News",
        description="The newest stories.",
        url=PAGE,
        snapshot=snapshot,
    )


def _item(link: str | None = "https://example.org/a") -> dict[str, Any]:
    return {"title": "T", "link": link, "published": None, "summary": "S", "extra": {}}


def test_the_body_has_exactly_the_contract_keys() -> None:
    feed = _feed(_snapshot([_item()]))

    assert set(feed) == {
        "pipe",
        "producedAt",
        "itemCount",
        "truncated",
        "items",
        "failedSources",
    }
    assert feed["pipe"] == {
        "id": "a2b3c4d5e6f7",
        "name": "AI Tech News",
        "description": "The newest stories.",
        "url": PAGE,
    }


def test_the_item_count_equals_the_number_of_items() -> None:
    assert _feed(_snapshot([_item(), _item()]))["itemCount"] == 2
    assert _feed(_snapshot([]))["itemCount"] == 0


def test_failed_sources_list_node_label_and_message() -> None:
    failed = [{"nodeId": "hn", "label": "Hacker News", "message": "returned 404"}]

    assert _feed(_snapshot([], failed_sources=failed))["failedSources"] == failed
    assert _feed(_snapshot([]))["failedSources"] == []


def test_produced_at_is_the_snapshot_time_not_the_request_time() -> None:
    feed = _feed(_snapshot([], produced_at=PRODUCED - timedelta(minutes=3)))

    assert feed["producedAt"] == "2026-11-19T09:57:00Z"


def test_truncated_is_passed_through() -> None:
    assert _feed(_snapshot([], truncated=True))["truncated"] is True


def test_non_web_links_are_served_as_null() -> None:
    items = [
        _item("https://example.org/ok"),
        _item("javascript:alert(1)"),
        _item("data:text/html,<script>1</script>"),
        _item(None),
        _item("//example.org/relative"),
    ]

    links = [i["link"] for i in _feed(_snapshot(items))["items"]]

    assert links == ["https://example.org/ok", None, None, None, None]


def test_the_input_snapshot_is_not_changed() -> None:
    items = [_item("javascript:alert(1)")]

    _feed(_snapshot(items))

    assert items[0]["link"] == "javascript:alert(1)"


def test_the_body_is_valid_json_that_round_trips() -> None:
    feed = _feed(_snapshot([_item()]))

    assert json.loads(json.dumps(feed)) == feed
