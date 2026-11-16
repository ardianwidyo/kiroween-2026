"""filter: keep items matching one rule on one field."""

from __future__ import annotations

from collections.abc import Callable
from datetime import datetime
from typing import Any

import re2

from engine.dates import normalize_date, parse_bound
from engine.item import MISSING, Item, get_field
from engine.schema_models import FilterConfig, Op


def _as_text(value: Any) -> str:
    return value.isoformat() if isinstance(value, datetime) else str(value)


def _contains_matcher(config: FilterConfig) -> Callable[[Any], bool]:
    needle = config.value or ""
    if config.caseSensitive:
        return lambda value: needle in _as_text(value)
    folded = needle.casefold()
    return lambda value: folded in _as_text(value).casefold()


def _regex_matcher(config: FilterConfig) -> Callable[[Any], bool]:
    prefix = "" if config.caseSensitive else "(?i)"
    try:
        compiled = re2.compile(prefix + (config.value or ""))
    except re2.error as exc:
        raise ValueError("the pattern is not a valid RE2 regular expression") from exc
    return lambda value: compiled.search(_as_text(value)) is not None


def _date_matcher(config: FilterConfig, now: datetime) -> Callable[[Any], bool]:
    lower = parse_bound(config.from_, now) if config.from_ else None
    upper = parse_bound(config.to, now) if config.to else None

    def matches(value: Any) -> bool:
        moment = normalize_date(value)
        if moment is None:
            return False
        return (lower is None or moment >= lower) and (upper is None or moment <= upper)

    return matches


def _matcher(config: FilterConfig, now: datetime) -> Callable[[Any], bool]:
    if config.op == Op.contains:
        return _contains_matcher(config)
    if config.op == Op.regex:
        return _regex_matcher(config)
    return _date_matcher(config, now)


def filter_items(items: list[Item], config: FilterConfig, *, now: datetime) -> list[Item]:
    """Keep matching items (or the non-matching ones when ``negate``).

    An item missing the field is never kept, with or without ``negate``.
    """
    matches = _matcher(config, now)
    negate = bool(config.negate)
    kept: list[Item] = []
    for item in items:
        value = get_field(item, config.field)
        if value is MISSING:
            continue
        if matches(value) != negate:
            kept.append(item)
    return kept
