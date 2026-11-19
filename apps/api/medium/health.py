"""Provider health: after a provider failure the medium reads as "unreachable" for a while."""

from __future__ import annotations

from collections.abc import Callable
from datetime import UTC, datetime, timedelta
from typing import Final

UNREACHABLE_WINDOW: Final = timedelta(minutes=5)


def _utc_now() -> datetime:
    return datetime.now(UTC)


class ProviderHealth:
    def __init__(
        self,
        clock: Callable[[], datetime] = _utc_now,
        window: timedelta = UNREACHABLE_WINDOW,
    ) -> None:
        self._clock = clock
        self._window = window
        self._last_failure: datetime | None = None

    def record_failure(self) -> None:
        self._last_failure = self._clock()

    def is_unreachable(self) -> bool:
        return self._last_failure is not None and self._clock() - self._last_failure < self._window
