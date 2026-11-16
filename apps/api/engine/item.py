"""Immutable item model and field helpers. Pure: no I/O."""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime
from types import MappingProxyType
from typing import Any, Final

from engine.dates import normalize_date

JSONValue = Any

STANDARD_FIELDS: Final = ("title", "link", "published", "summary")

# Rank of each value type when sorting: dates, then numbers, then text, then booleans.
_RANK_DATE: Final = 0
_RANK_NUMBER: Final = 1
_RANK_TEXT: Final = 2
_RANK_BOOL: Final = 3
_RANK_OTHER: Final = 4


class _Missing:
    """Sentinel for "this item has no value for that field"."""

    _instance: _Missing | None = None

    def __new__(cls) -> _Missing:
        if cls._instance is None:
            cls._instance = super().__new__(cls)
        return cls._instance

    def __repr__(self) -> str:
        return "MISSING"

    def __bool__(self) -> bool:
        return False


MISSING: Final = _Missing()


@dataclass(frozen=True)
class Item:
    """One normalized record. Never mutated: operators return new Items."""

    title: str = ""
    link: str = ""
    published: datetime | None = None
    summary: str = ""
    extra: Mapping[str, JSONValue] = field(default_factory=dict)

    def __post_init__(self) -> None:
        object.__setattr__(self, "extra", MappingProxyType(dict(self.extra)))


def get_field(item: Item, name: str) -> Any:
    """Return the field value, or MISSING when absent, null, or an empty standard field."""
    if name in STANDARD_FIELDS:
        value = getattr(item, name)
        return MISSING if value is None or value == "" else value
    value = item.extra.get(name, MISSING)
    return MISSING if value is None else value


def with_field(item: Item, name: str, value: JSONValue) -> Item:
    """Return a copy of ``item`` with ``name`` set to ``value``."""
    if name == "published":
        return replace(item, published=normalize_date(value))
    text = "" if value is None else str(value)
    if name == "title":
        return replace(item, title=text)
    if name == "link":
        return replace(item, link=text)
    if name == "summary":
        return replace(item, summary=text)
    return replace(item, extra={**item.extra, name: _json_safe(value)})


def without_field(item: Item, name: str) -> Item:
    """Return a copy of ``item`` with ``name`` removed (standard fields are reset)."""
    if name == "published":
        return replace(item, published=None)
    if name == "title":
        return replace(item, title="")
    if name == "link":
        return replace(item, link="")
    if name == "summary":
        return replace(item, summary="")
    return replace(item, extra={k: v for k, v in item.extra.items() if k != name})


def _as_number(value: Any) -> float | int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float):
        return value if math.isfinite(value) else None
    if isinstance(value, str):
        text = value.strip()
        if not text or "_" in text:
            return None
        try:
            number = float(text)
        except ValueError:
            return None
        return number if math.isfinite(number) else None
    return None


def sort_key(value: Any) -> tuple[int, Any]:
    """Comparable key: dates < numbers < text (case-folded) < booleans."""
    if isinstance(value, datetime):
        return (_RANK_DATE, value)
    if isinstance(value, bool):
        return (_RANK_BOOL, int(value))
    number = _as_number(value)
    if number is not None:
        return (_RANK_NUMBER, number)
    if isinstance(value, str):
        return (_RANK_TEXT, value.casefold())
    return (_RANK_OTHER, str(value))


def format_utc(moment: datetime) -> str:
    return moment.astimezone(UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _json_safe(value: Any) -> Any:
    """Make a value JSON-serializable: dates become ISO 8601 UTC text."""
    if isinstance(value, datetime):
        return format_utc(value)
    if isinstance(value, Mapping):
        return {k: _json_safe(v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        return [_json_safe(v) for v in value]
    return value


def to_json(item: Item) -> dict[str, Any]:
    """Serialize an item for API responses; ``published`` becomes ISO 8601 UTC with ``Z``."""
    published = None
    if item.published is not None:
        published = format_utc(item.published)
    return {
        "title": item.title,
        "link": item.link,
        "published": published,
        "summary": item.summary,
        "extra": _json_safe(item.extra),
    }
