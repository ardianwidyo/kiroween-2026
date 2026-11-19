"""Provider health: "unreachable" for 5 minutes after a provider failure."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from medium.health import ProviderHealth


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 11, 18, 12, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


def test_is_reachable_until_a_failure_is_recorded() -> None:
    assert ProviderHealth(Clock()).is_unreachable() is False


def test_is_unreachable_for_five_minutes_after_a_failure() -> None:
    clock = Clock()
    health = ProviderHealth(clock)

    health.record_failure()
    clock.now += timedelta(minutes=4, seconds=59)
    assert health.is_unreachable() is True

    clock.now += timedelta(seconds=2)
    assert health.is_unreachable() is False


def test_a_new_failure_restarts_the_window() -> None:
    clock = Clock()
    health = ProviderHealth(clock)
    health.record_failure()
    clock.now += timedelta(minutes=4)

    health.record_failure()
    clock.now += timedelta(minutes=4)

    assert health.is_unreachable() is True
