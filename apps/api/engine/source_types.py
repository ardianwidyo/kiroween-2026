"""Types that connect the engine to injected sources. Pure: no I/O."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from engine.item import Item


@dataclass(frozen=True)
class SourceResult:
    """What a source fetcher returns."""

    items: list[Item]
    truncated: bool = False
    warnings: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class RunContext:
    """Values injected into operators so they stay pure."""

    now: datetime


# A fetcher takes a node config and an opaque fetch context (an HTTP client and resolver).
SourceFetcher = Callable[[Any, Any], Awaitable[SourceResult]]
