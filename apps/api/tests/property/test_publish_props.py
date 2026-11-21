"""Properties of the feeds, ids and keys (spec 004)."""

from __future__ import annotations

import json
import re
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from typing import Any

import feedparser
from hypothesis import given, settings
from hypothesis import strategies as st

from publish.ids import hash_key, new_manage_key, new_pipe_id, verify_key
from publish.json_feed import build_json_feed
from publish.rss import render_rss
from publish.snapshot import MAX_ITEMS, Snapshot

PRODUCED = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)
PAGE = "https://example.org/p/a2b3c4d5e6f7"
ALLOWED_CHILDREN = {"title", "link", "description", "pubDate", "guid"}
WEB = re.compile(r"^https?://", re.IGNORECASE)

text = st.text()  # every character, control characters and emoji included
nasty = st.sampled_from(["<", "&", "]]>", "<script>", "\x00", "\x1f", "👻", "\ud800"])
field = st.one_of(text, st.lists(nasty | text, max_size=4).map("".join))
link = st.one_of(
    st.none(), field, st.sampled_from(["javascript:alert(1)", "data:text/html,x", "https://a.b/c"])
)
item: st.SearchStrategy[dict[str, Any]] = st.fixed_dictionaries(
    {
        "title": field,
        "link": link,
        "published": st.none() | field,
        "summary": field,
        "extra": st.just({}),
    }
)
items = st.lists(item, max_size=130)


def _snapshot(entries: list[dict[str, Any]]) -> Snapshot:
    return Snapshot({}, PRODUCED, entries[:MAX_ITEMS], len(entries) > MAX_ITEMS, [], False)


def _rss(entries: list[dict[str, Any]]) -> bytes:
    return render_rss(name="n", description="d", page_url=PAGE, produced_at=PRODUCED, items=entries)


@given(entries=items)
def test_the_rss_parses_and_no_item_text_becomes_markup(entries: list[dict[str, Any]]) -> None:
    body = _rss(entries)

    root = ET.fromstring(body)
    elements = root.findall("channel/item")
    assert len(elements) == min(len(entries), MAX_ITEMS)
    for element in elements:
        assert {child.tag for child in element} <= ALLOWED_CHILDREN
        title = element.find("title")
        assert title is not None and len(title) == 0  # no child elements made from the text
    feedparser.parse(body)  # reads it without raising


@given(entries=items)
def test_the_item_count_is_at_most_100(entries: list[dict[str, Any]]) -> None:
    assert len(ET.fromstring(_rss(entries)).findall("channel/item")) <= 100


@given(entries=items)
def test_every_rss_link_is_a_web_address(entries: list[dict[str, Any]]) -> None:
    for element in ET.fromstring(_rss(entries)).findall("channel/item"):
        value = element.findtext("link")
        assert value is None or WEB.match(value)


@given(entries=items)
def test_the_json_feed_round_trips_and_every_link_is_null_or_a_web_address(
    entries: list[dict[str, Any]],
) -> None:
    feed = build_json_feed(
        pipe_id="a2b3c4d5e6f7", name="n", description="d", url=PAGE, snapshot=_snapshot(entries)
    )

    assert json.loads(json.dumps(feed)) == feed
    for entry in feed["items"]:
        assert entry["link"] is None or WEB.match(entry["link"])


@settings(max_examples=500)
@given(key=st.text(), other=st.text())
def test_a_key_verifies_only_against_its_own_digest(key: str, other: str) -> None:
    assert verify_key(key, hash_key(key))
    assert other == key or not verify_key(other, hash_key(key))


@settings(max_examples=500)
@given(st.integers(min_value=0, max_value=50))
def test_generated_ids_and_keys_have_the_right_shape(_: int) -> None:
    assert re.fullmatch(r"[a-z2-7]{12}", new_pipe_id())
    assert re.fullmatch(r"[A-Za-z0-9_-]{32}", new_manage_key())
