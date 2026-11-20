"""Which item links may leave the service: web addresses only."""

from __future__ import annotations

from typing import Any
from urllib.parse import urlsplit


def web_link(value: Any) -> str | None:
    """The link when it is an ``http`` or ``https`` address with a host, otherwise ``None``.

    ``javascript:``, ``data:``, relative and scheme-less values are never passed on.
    """
    if not isinstance(value, str):
        return None
    try:
        parts = urlsplit(value.strip())
    except ValueError:
        return None
    if parts.scheme.lower() not in {"http", "https"} or not parts.netloc:
        return None
    return value.strip()
