"""The RSS 2.0 feed of a snapshot (research R7)."""

from __future__ import annotations

import hashlib
import json
import re
import xml.etree.ElementTree as ET
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

import feedparser

from publish.rss import render_rss

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "publish"
PRODUCED = datetime(2026, 11, 19, 10, 0, tzinfo=UTC)
PAGE = "https://example.org/p/a2b3c4d5e6f7"
XML_FORBIDDEN = re.compile("[\x00-\x08\x0b\x0c\x0e-\x1f]")


def _items(name: str) -> list[dict[str, Any]]:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))  # type: ignore[no-any-return]


def _render(items: list[dict[str, Any]]) -> bytes:
    return render_rss(
        name="AI Tech News",
        description="The newest stories.",
        page_url=PAGE,
        produced_at=PRODUCED,
        items=items,
    )


def _item(**fields: Any) -> dict[str, Any]:
    base = {"title": "T", "link": "https://example.org/a", "published": None, "summary": "S"}
    return {**base, **fields, "extra": {}}


def test_the_feed_is_well_formed_and_feedparser_reads_it_without_errors() -> None:
    body = _render([_item(published="2026-11-19T09:12:00Z")])

    ET.fromstring(body)
    parsed = feedparser.parse(body)
    assert not parsed.bozo
    assert parsed.feed.title == "AI Tech News"
    assert len(parsed.entries) == 1


def test_the_channel_has_title_description_link_build_date_and_generator() -> None:
    channel = ET.fromstring(_render([])).find("channel")
    assert channel is not None

    assert channel.findtext("title") == "AI Tech News"
    assert channel.findtext("description") == "The newest stories."
    assert channel.findtext("link") == PAGE
    assert channel.findtext("lastBuildDate") == "Thu, 19 Nov 2026 10:00:00 +0000"
    assert channel.findtext("generator") == "Phantom Pipes"


def test_an_item_has_title_description_rfc822_date_and_a_stable_guid() -> None:
    items = [_item(title="Hello", link="https://example.org/x", published="2026-11-19T09:12:00Z")]

    first = ET.fromstring(_render(items)).find("channel/item")
    second = ET.fromstring(_render(items)).find("channel/item")

    assert first is not None and second is not None
    assert first.findtext("title") == "Hello"
    assert first.findtext("description") == "S"
    assert first.findtext("pubDate") == "Thu, 19 Nov 2026 09:12:00 +0000"
    guid = first.find("guid")
    assert guid is not None and guid.get("isPermaLink") == "false"
    expected = hashlib.sha1(b"https://example.org/x\nHello", usedforsecurity=False).hexdigest()
    assert guid.text == expected
    assert second.findtext("guid") == expected


def test_only_web_links_are_emitted() -> None:
    items = [
        _item(link="https://example.org/ok"),
        _item(link="http://example.org/ok"),
        _item(link="javascript:alert(1)"),
        _item(link="data:text/html,<script>1</script>"),
        _item(link=None),
        _item(link="ftp://example.org/file"),
    ]

    elements = ET.fromstring(_render(items)).findall("channel/item")

    links = [e.findtext("link") for e in elements]
    assert links == ["https://example.org/ok", "http://example.org/ok", None, None, None, None]


def test_a_missing_title_becomes_untitled_and_a_missing_date_leaves_out_pubdate() -> None:
    item = ET.fromstring(_render([_item(title="", published=None)])).find("channel/item")

    assert item is not None
    assert item.findtext("title") == "(untitled)"
    assert item.find("pubDate") is None


def test_an_unreadable_date_leaves_out_pubdate() -> None:
    item = ET.fromstring(_render([_item(published="not a date")])).find("channel/item")

    assert item is not None and item.find("pubDate") is None


def test_hostile_text_never_becomes_markup_and_reads_back_the_same() -> None:
    items = _items("items_hostile.json")

    root = ET.fromstring(_render(items))
    elements = root.findall("channel/item")

    assert len(elements) == len(items)
    for element, source in zip(elements, items, strict=True):
        assert {child.tag for child in element} <= {
            "title",
            "link",
            "description",
            "pubDate",
            "guid",
        }
        expected_title = XML_FORBIDDEN.sub("", source["title"]) or "(untitled)"
        assert element.findtext("title") == expected_title
        assert (element.findtext("description") or "") == XML_FORBIDDEN.sub("", source["summary"])
    assert "👻" * 5000 in {e.findtext("title") for e in elements}
    assert "<script>" not in _render(items).decode().replace("&lt;script&gt;", "")


def test_an_empty_output_is_a_valid_channel_with_no_items() -> None:
    body = _render([])

    assert ET.fromstring(body).findall("channel/item") == []
    assert not feedparser.parse(body).bozo


def test_the_feed_carries_at_most_100_items() -> None:
    assert len(ET.fromstring(_render([_item() for _ in range(150)])).findall("channel/item")) == 100


def test_a_self_link_is_added_when_the_feed_address_is_given() -> None:
    body = render_rss(
        name="n",
        description="d",
        page_url=PAGE,
        produced_at=PRODUCED,
        items=[],
        self_url=PAGE + ".rss",
    )

    link = ET.fromstring(body).find("channel/{http://www.w3.org/2005/Atom}link")
    assert link is not None
    assert link.attrib == {
        "href": PAGE + ".rss",
        "rel": "self",
        "type": "application/rss+xml",
    }
    parsed = feedparser.parse(body)
    assert not parsed.bozo
    assert any(entry.get("rel") == "self" for entry in parsed.feed.links)


def test_there_is_no_self_link_without_a_feed_address() -> None:
    assert ET.fromstring(_render([])).find("channel/{http://www.w3.org/2005/Atom}link") is None
