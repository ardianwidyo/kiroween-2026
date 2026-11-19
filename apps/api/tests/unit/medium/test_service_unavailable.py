"""When the medium is unavailable: saved answers for the examples, friendly errors otherwise."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest

from medium.budget import DailyBudget
from medium.catalog import load_catalog
from medium.health import ProviderHealth
from medium.providers.scripted import ScriptedProvider
from medium.saved import SavedAnswer, load_saved_answers
from medium.service import MediumError, PipeOutcome, SummonDeps, summon

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "medium"
CATALOG = load_catalog()
SAVED = load_saved_answers(catalog=CATALOG)
EXAMPLE: SavedAnswer = SAVED[0]


class Clock:
    def __init__(self) -> None:
        self.now = datetime(2026, 11, 18, 12, 0, tzinfo=UTC)

    def __call__(self) -> datetime:
        return self.now


def _valid() -> str:
    return (FIXTURES / "valid_answer.json").read_text(encoding="utf-8")


def _deps(
    provider: ScriptedProvider | None,
    *,
    cap: int = 300,
    clock: Clock | None = None,
) -> SummonDeps:
    clock = clock or Clock()
    return SummonDeps(
        provider=provider,
        catalog=CATALOG,
        saved=SAVED,
        budget=DailyBudget(cap, clock),
        health=ProviderHealth(clock),
    )


def _script(*names: str) -> ScriptedProvider:
    return ScriptedProvider.from_names(",".join(names), {"valid": _valid()})


async def test_with_no_provider_an_unchanged_example_gets_its_saved_answer() -> None:
    deps = _deps(None)

    outcome = await summon(EXAMPLE.request, EXAMPLE.id, deps)

    assert isinstance(outcome, PipeOutcome)
    assert outcome.saved_answer is True
    assert outcome.pipe == EXAMPLE.answer.pipe
    assert outcome.attempts == 1


async def test_a_saved_answer_does_not_use_up_the_daily_budget() -> None:
    deps = _deps(None, cap=1)

    await summon(EXAMPLE.request, EXAMPLE.id, deps)
    await summon(EXAMPLE.request, EXAMPLE.id, deps)

    assert deps.budget.exhausted() is False


async def test_with_no_provider_an_edited_example_is_unavailable() -> None:
    deps = _deps(None)

    with pytest.raises(MediumError) as caught:
        await summon(EXAMPLE.request + " plus more", EXAMPLE.id, deps)

    assert (caught.value.kind, caught.value.reason) == ("unavailable", "not_configured")


async def test_with_no_provider_a_typed_request_is_unavailable() -> None:
    with pytest.raises(MediumError) as caught:
        await summon("my own request", None, _deps(None))

    assert (caught.value.kind, caught.value.reason) == ("unavailable", "not_configured")


async def test_a_wrong_example_id_does_not_get_a_saved_answer() -> None:
    with pytest.raises(MediumError):
        await summon(EXAMPLE.request, SAVED[1].id, _deps(None))


async def test_when_the_cap_is_reached_examples_still_work_and_typed_requests_rest() -> None:
    provider = _script("valid")
    deps = _deps(provider, cap=0)

    outcome = await summon(EXAMPLE.request, EXAMPLE.id, deps)
    assert isinstance(outcome, PipeOutcome) and outcome.saved_answer is True

    with pytest.raises(MediumError) as caught:
        await summon("my own request", None, deps)
    assert (caught.value.kind, caught.value.reason) == ("unavailable", "resting")
    assert provider.calls == []


async def test_when_a_provider_is_usable_an_example_goes_to_the_live_provider() -> None:
    provider = _script("valid")
    deps = _deps(provider)

    outcome = await summon(EXAMPLE.request, EXAMPLE.id, deps)

    assert isinstance(outcome, PipeOutcome)
    assert outcome.saved_answer is False
    assert len(provider.calls) == 1


async def test_every_live_summon_reserves_one_unit_of_budget_before_the_call() -> None:
    provider = _script("valid", "valid")
    deps = _deps(provider, cap=1)

    await summon("first", None, deps)

    with pytest.raises(MediumError) as caught:
        await summon("second", None, deps)
    assert caught.value.reason == "resting"
    assert len(provider.calls) == 1


async def test_a_retry_uses_no_extra_budget() -> None:
    provider = _script("invalid", "valid")
    deps = _deps(provider, cap=1)

    outcome = await summon("first", None, deps)

    assert isinstance(outcome, PipeOutcome) and outcome.attempts == 2


@pytest.mark.parametrize("failure", ["timeout", "unavailable", "error"])
async def test_an_outage_on_an_unchanged_example_falls_back_to_the_saved_answer(
    failure: str,
) -> None:
    provider = _script(failure)
    deps = _deps(provider)

    outcome = await summon(EXAMPLE.request, EXAMPLE.id, deps)

    assert isinstance(outcome, PipeOutcome)
    assert outcome.saved_answer is True
    assert deps.health.is_unreachable() is True


@pytest.mark.parametrize(
    ("failure", "kind"),
    [("timeout", "timeout"), ("unavailable", "unavailable"), ("error", "error")],
)
async def test_an_outage_on_a_typed_request_is_an_error(failure: str, kind: str) -> None:
    deps = _deps(_script(failure))

    with pytest.raises(MediumError) as caught:
        await summon("my own request", None, deps)

    assert caught.value.kind == kind
    assert deps.health.is_unreachable() is True


async def test_a_refusal_is_an_error_but_not_an_outage() -> None:
    deps = _deps(_script("refused"))

    with pytest.raises(MediumError) as caught:
        await summon("my own request", None, deps)

    assert caught.value.kind == "error"
    assert deps.health.is_unreachable() is False


async def test_after_a_failure_typed_requests_skip_the_provider_for_five_minutes() -> None:
    clock = Clock()
    provider = _script("error", "valid")
    deps = _deps(provider, clock=clock)
    with pytest.raises(MediumError):
        await summon("first", None, deps)

    with pytest.raises(MediumError) as caught:
        await summon("second", None, deps)
    assert (caught.value.kind, caught.value.reason) == ("unavailable", "unreachable")
    assert len(provider.calls) == 1

    clock.now += timedelta(minutes=5, seconds=1)
    outcome = await summon("third", None, deps)
    assert isinstance(outcome, PipeOutcome) and outcome.saved_answer is False


async def test_after_a_failure_examples_are_served_from_their_saved_answers() -> None:
    clock = Clock()
    provider = _script("error", "valid")
    deps = _deps(provider, clock=clock)
    await summon(EXAMPLE.request, EXAMPLE.id, deps)

    outcome = await summon(EXAMPLE.request, EXAMPLE.id, deps)

    assert isinstance(outcome, PipeOutcome) and outcome.saved_answer is True
    assert len(provider.calls) == 1


async def test_the_deps_can_swap_the_provider_without_touching_the_rest() -> None:
    deps = _deps(None)
    swapped = replace(deps, provider=_script("valid"))

    outcome = await summon("my own request", None, swapped)

    assert isinstance(outcome, PipeOutcome)
