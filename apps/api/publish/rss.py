"""RSS 2.0 for a snapshot (research R7).

The XML library escapes every text value, so item text can never become markup. Characters
that XML 1.0 forbids are removed first, because no escaping can represent them.
"""

from __future__ import annotations

import hashlib
import re
import xml.etree.ElementTree as ET
from collections.abc import Mapping, Sequence
from datetime import UTC, datetime
from email.utils import format_datetime
from typing import Any, Final

from publish.links import web_link
from publish.snapshot import MAX_ITEMS

GENERATOR: Final = "Phantom Pipes"
ATOM_NS: Final = "http://www.w3.org/2005/Atom"
ET.register_namespace("atom", ATOM_NS)
UNTITLED: Final = "(untitled)"
# Everything XML 1.0 allows is \t \n \r, U+0020..U+D7FF, U+E000..U+FFFD and U+10000..U+10FFFF.
_XML_FORBIDDEN: Final = re.compile("[^\t\n\r\x20-퟿-�\U00010000-\U0010ffff]")


def clean(value: Any) -> str:
    """Text for an XML element: a string, with the characters XML 1.0 forbids removed."""
    return _XML_FORBIDDEN.sub("", value) if isinstance(value, str) else ""


def _rfc822(value: Any) -> str | None:
    if not isinstance(value, str) or not value:
        return None
    try:
        moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        return None
    return format_datetime(moment if moment.tzinfo else moment.replace(tzinfo=UTC))


def _guid(link: Any, title: Any) -> str:
    seed = f"{link if isinstance(link, str) else ''}\n{title if isinstance(title, str) else ''}"
    return hashlib.sha1(seed.encode("utf-8", "replace"), usedforsecurity=False).hexdigest()


def _add(parent: ET.Element, tag: str, text: str) -> ET.Element:
    element = ET.SubElement(parent, tag)
    element.text = text
    return element


def _add_item(channel: ET.Element, item: Mapping[str, Any]) -> None:
    element = ET.SubElement(channel, "item")
    _add(element, "title", clean(item.get("title")) or UNTITLED)
    link = web_link(item.get("link"))
    if link is not None:
        _add(element, "link", clean(link))
    summary = clean(item.get("summary"))
    if summary:
        _add(element, "description", summary)
    pub_date = _rfc822(item.get("published"))
    if pub_date is not None:
        _add(element, "pubDate", pub_date)
    guid = _add(element, "guid", _guid(item.get("link"), item.get("title")))
    guid.set("isPermaLink", "false")


def render_rss(
    *,
    name: str,
    description: str,
    page_url: str,
    produced_at: datetime,
    items: Sequence[Mapping[str, Any]],
    self_url: str | None = None,
) -> bytes:
    rss = ET.Element("rss", {"version": "2.0"})
    channel = ET.SubElement(rss, "channel")
    _add(channel, "title", clean(name))
    _add(channel, "link", clean(page_url))
    _add(channel, "description", clean(description))
    _add(channel, "lastBuildDate", format_datetime(produced_at))
    _add(channel, "generator", GENERATOR)
    if self_url:  # the feed's own address, which feed readers and validators ask for
        ET.SubElement(
            channel,
            f"{{{ATOM_NS}}}link",
            {"href": clean(self_url), "rel": "self", "type": "application/rss+xml"},
        )
    for item in items[:MAX_ITEMS]:
        _add_item(channel, item)
    body: bytes = ET.tostring(rss, encoding="utf-8", xml_declaration=True)
    return body
