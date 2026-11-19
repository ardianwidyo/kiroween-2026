"""Daily budget: an in-memory cap on live summons, reset each UTC day."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from medium.budget import DEFAULT_DAILY_CAP, DailyBudget, cap_from_env


class Clock:
    def __init__(self, now: datetime) -> None:
        self.now = now

    def __call__(self) -> datetime:
        return self.now


def _clock() -> Clock:
    return Clock(datetime(2026, 11, 18, 23, 0, tzinfo=UTC))


def test_reserves_until_the_cap_is_reached() -> None:
    budget = DailyBudget(cap=2, clock=_clock())

    assert [budget.reserve(), budget.reserve(), budget.reserve()] == [True, True, False]
    assert budget.exhausted() is True


def test_is_not_exhausted_before_the_cap() -> None:
    budget = DailyBudget(cap=2, clock=_clock())
    budget.reserve()

    assert budget.exhausted() is False


def test_resets_on_a_new_utc_day() -> None:
    clock = _clock()
    budget = DailyBudget(cap=1, clock=clock)
    budget.reserve()
    assert budget.exhausted() is True

    clock.now += timedelta(hours=2)

    assert budget.exhausted() is False
    assert budget.reserve() is True


def test_a_cap_of_zero_is_always_exhausted() -> None:
    budget = DailyBudget(cap=0, clock=_clock())

    assert budget.exhausted() is True
    assert budget.reserve() is False


def test_the_cap_defaults_to_300() -> None:
    assert DEFAULT_DAILY_CAP == 300
    assert cap_from_env({}) == 300


def test_the_cap_comes_from_the_environment() -> None:
    assert cap_from_env({"PHANTOM_MEDIUM_DAILY_CAP": "7"}) == 7


@pytest.mark.parametrize("value", ["abc", "-1", ""])
def test_a_bad_cap_value_is_rejected_loudly(value: str) -> None:
    with pytest.raises(ValueError, match="PHANTOM_MEDIUM_DAILY_CAP"):
        cap_from_env({"PHANTOM_MEDIUM_DAILY_CAP": value})
