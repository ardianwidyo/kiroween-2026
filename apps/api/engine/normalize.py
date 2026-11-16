"""Turn raw source records into Items. Pure: no I/O."""

from __future__ import annotations

import json
from collections.abc import Mapping
from typing import Any, Final

from engine.dates import normalize_date
from engine.item import Item
from engine.schema_models import FieldMap

MAX_ITEMS: Final = 500

ABSENT: Final = object()

# Same-named keys first, then these aliases (matched case-insensitively).
_ALIASES: Final[dict[str, tuple[str, ...]]] = {
    "title": ("title",),
    "link": ("link", "url"),
    "published": ("published", "date", "time", "pubdate"),
    "summary": ("summary", "description"),
}


def lookup_path(data: Any, path: str) -> Any:
    """Follow a dotted path (``properties.mag``, ``items.0.name``); ABSENT if it breaks."""
    if not path:
        return ABSENT
    current = data
    for part in path.split("."):
        if isinstance(current, Mapping):
            if part not in current:
                return ABSENT
            current = current[part]
        elif isinstance(current, list) and part.isdigit() and int(part) < len(current):
            current = current[int(part)]
        else:
            return ABSENT
    return current


def _text(value: Any) -> str:
    if value is ABSENT or value is None:
        return ""
    if isinstance(value, str):
        return value
    if isinstance(value, Mapping | list):
        return json.dumps(value, ensure_ascii=False, default=str)
    return str(value)


def _alias_key(record: Mapping[str, Any], standard: str) -> str | None:
    lowered = {str(key).lower(): key for key in record}
    for alias in _ALIASES[standard]:
        if alias in lowered:
            return str(lowered[alias])
    return None


def from_record(
    record: Mapping[str, Any],
    fields: FieldMap | None = None,
    extra_paths: Mapping[str, str] | None = None,
) -> Item:
    """Normalize a JSON object or CSV row into an Item.

    Mapped keys become standard fields and are not repeated in ``extra``. Every other
    top-level key stays as an extra field. ``extra_paths`` lifts nested values into flat
    extra fields.
    """
    consumed: set[str] = set()
    values: dict[str, Any] = {}
    for standard in _ALIASES:
        explicit = getattr(fields, standard, None) if fields is not None else None
        if explicit:
            values[standard] = lookup_path(record, explicit)
            consumed.add(explicit.split(".")[0])
        else:
            key = _alias_key(record, standard)
            values[standard] = record[key] if key is not None else ABSENT
            if key is not None:
                consumed.add(key)

    extra: dict[str, Any] = {
        str(key): value for key, value in record.items() if str(key) not in consumed
    }
    for name, path in (extra_paths or {}).items():
        value = lookup_path(record, path)
        if value is not ABSENT:
            extra[name] = value

    published = values["published"]
    return Item(
        title=_text(values["title"]),
        link=_text(values["link"]),
        published=None if published is ABSENT else normalize_date(published),
        summary=_text(values["summary"]),
        extra=extra,
    )


def from_feed_entry(entry: Mapping[str, Any]) -> Item:
    """Normalize one feedparser entry (RSS or Atom)."""
    published = (
        normalize_date(entry.get("published_parsed"))
        or normalize_date(entry.get("updated_parsed"))
        or normalize_date(entry.get("published"))
        or normalize_date(entry.get("updated"))
    )
    extra: dict[str, Any] = {}
    for key in ("author", "comments", "id"):
        value = entry.get(key)
        if value:
            extra[key] = _text(value)
    tags = [tag.get("term") for tag in entry.get("tags", []) if tag.get("term")]
    if tags:
        extra["tags"] = tags
    return Item(
        title=_text(entry.get("title")),
        link=_text(entry.get("link")),
        published=published,
        summary=_text(entry.get("summary") or entry.get("description")),
        extra=extra,
    )


def cap_items(items: list[Item]) -> tuple[list[Item], bool]:
    """Keep the first MAX_ITEMS items; the flag says whether any were dropped."""
    return items[:MAX_ITEMS], len(items) > MAX_ITEMS
