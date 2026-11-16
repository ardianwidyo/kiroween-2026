"""Date normalization and relative date bounds. Pure: no I/O, no clock."""

from __future__ import annotations

import math
import re
import time
from datetime import UTC, datetime, timedelta
from email.utils import parsedate_to_datetime
from typing import Any

from dateutil import parser as dateutil_parser

# Epoch values above this are milliseconds (10^11 s is the year 5138; 10^11 ms is 1973).
EPOCH_MS_THRESHOLD = 10**11

_EPOCH_STRING = re.compile(r"^\d{9,13}$")
_DURATION = re.compile(r"^(-)?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$")
# Two different defaults reveal strings that dateutil had to fill in (e.g. "12").
_DEFAULT_A = datetime(2000, 1, 1)
_DEFAULT_B = datetime(2001, 2, 2)


def _to_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _from_epoch(number: float) -> datetime:
    seconds = number / 1000 if abs(number) > EPOCH_MS_THRESHOLD else number
    return datetime.fromtimestamp(seconds, UTC)


def _parse_text(text: str) -> datetime | None:
    if _EPOCH_STRING.match(text):
        return _from_epoch(int(text))
    try:
        return _to_utc(datetime.fromisoformat(text))
    except ValueError:
        pass
    try:
        return _to_utc(parsedate_to_datetime(text))
    except (ValueError, TypeError):
        pass
    first = dateutil_parser.parse(text, default=_DEFAULT_A)
    second = dateutil_parser.parse(text, default=_DEFAULT_B)
    if first != second:
        return None
    return _to_utc(first)


def _normalize(value: Any) -> datetime | None:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, datetime):
        return _to_utc(value)
    if isinstance(value, time.struct_time):
        return datetime(*value[:6], tzinfo=UTC)
    if isinstance(value, int | float):
        return _from_epoch(value) if math.isfinite(value) else None
    if isinstance(value, str):
        text = value.strip()
        return _parse_text(text) if text else None
    return None


def normalize_date(value: Any) -> datetime | None:
    """Return a timezone-aware UTC datetime, or None when ``value`` is not a date."""
    try:
        return _normalize(value)
    except (ValueError, OverflowError, TypeError, OSError):
        return None


def parse_bound(text: str, now: datetime) -> datetime:
    """Parse a filter bound: an absolute date-time or a duration such as ``-P3D``.

    A leading ``-`` means before ``now``; no sign means after ``now``. Supported units
    are weeks, days, hours, minutes and seconds. Raises ValueError for anything else.
    """
    match = _DURATION.match(text.strip())
    if match:
        negative, weeks, days, hours, minutes, seconds = match.groups()
        if all(part is None for part in (weeks, days, hours, minutes, seconds)):
            raise ValueError(f"'{text}' is not a valid duration")
        delta = timedelta(
            weeks=int(weeks or 0),
            days=int(days or 0),
            hours=int(hours or 0),
            minutes=int(minutes or 0),
            seconds=int(seconds or 0),
        )
        return now - delta if negative else now + delta
    parsed = normalize_date(text)
    if parsed is None:
        raise ValueError(f"'{text}' is not a valid date or duration")
    return parsed


def is_relative_bound(text: str) -> bool:
    """True when ``text`` is a duration such as ``-P3D`` rather than an absolute date."""
    return _DURATION.match(text.strip()) is not None
