"""A daily cap on live summons, kept in memory and reset each UTC day (research R7)."""

from __future__ import annotations

from collections.abc import Callable, Mapping
from datetime import UTC, date, datetime
from typing import Final

DEFAULT_DAILY_CAP: Final = 300
CAP_ENV: Final = "PHANTOM_MEDIUM_DAILY_CAP"


def cap_from_env(env: Mapping[str, str]) -> int:
    raw = env.get(CAP_ENV)
    if raw is None:
        return DEFAULT_DAILY_CAP
    try:
        cap = int(raw)
    except ValueError:
        cap = -1
    if cap < 0:
        raise ValueError(f"{CAP_ENV} must be a whole number, 0 or more (got {raw!r})")
    return cap


def _utc_now() -> datetime:
    return datetime.now(UTC)


class DailyBudget:
    def __init__(self, cap: int, clock: Callable[[], datetime] = _utc_now) -> None:
        self._cap = cap
        self._clock = clock
        self._day: date = clock().date()
        self._used = 0

    def _roll(self) -> None:
        today = self._clock().date()
        if today != self._day:
            self._day, self._used = today, 0

    def reserve(self) -> bool:
        """Take one unit before calling the provider. Never refunded."""
        self._roll()
        if self._used >= self._cap:
            return False
        self._used += 1
        return True

    def exhausted(self) -> bool:
        self._roll()
        return self._used >= self._cap
