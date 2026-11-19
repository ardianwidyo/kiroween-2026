"""The two-attempt loop (US2): one retry with the problems found, never more."""

from __future__ import annotations

import asyncio
from collections.abc import Sequence
from pathlib import Path

import pytest

from medium.catalog import load_catalog
from medium.providers import ProviderReply, Turn
from medium.providers.scripted import ScriptedProvider
from medium.saved import load_saved_answers
from medium.service import (
    FAILED_MESSAGE,
    DeclinedOutcome,
    FailedOutcome,
    MediumError,
    PipeOutcome,
    SummonDeps,
    summon,
)

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "medium"
REQUEST = "Merge tech news from Hacker News and arXiv AI, newest first, top 10."


def _text(name: str) -> str:
    return (FIXTURES / name).read_text(encoding="utf-8")


def _deps(provider: object, timeout_s: float = 30.0) -> SummonDeps:
    catalog = load_catalog()
    return SummonDeps(
        provider=provider,  # type: ignore[arg-type]
        catalog=catalog,
        saved=load_saved_answers(catalog=catalog),
        timeout_s=timeout_s,
    )


def _provider(*steps: str) -> ScriptedProvider:
    return ScriptedProvider(
        [_text(step) if step.endswith((".json", ".txt")) else step for step in steps]
    )


async def test_an_invalid_then_a_valid_answer_is_a_pipe_after_two_attempts() -> None:
    provider = _provider("invalid_cycle.json", "valid_answer.json")

    outcome = await summon(REQUEST, None, _deps(provider))

    assert isinstance(outcome, PipeOutcome)
    assert outcome.attempts == 2
    assert len(provider.calls) == 2


async def test_the_retry_carries_the_request_the_first_answer_and_every_problem() -> None:
    provider = _provider("invalid_cycle.json", "valid_answer.json")

    await summon(REQUEST, None, _deps(provider))

    first_turns, _ = provider.calls[0]
    second_turns, _ = provider.calls[1]
    assert second_turns[0] == first_turns[0]
    assert second_turns[0]["content"] == f"<request>{REQUEST}</request>"
    assert second_turns[1]["role"] == "assistant"
    assert second_turns[1]["content"] == ({"type": "text", "text": _text("invalid_cycle.json")},)
    feedback = second_turns[2]["content"]
    assert feedback.startswith("Your answer was rejected. Problems:")
    assert feedback.count("\n- [") >= 1
    assert feedback.rstrip().endswith("Return a corrected answer as the same JSON envelope.")


async def test_two_invalid_answers_fail_with_exactly_two_calls() -> None:
    provider = _provider("invalid_cycle.json", "invalid_two_outputs.json")

    outcome = await summon(REQUEST, None, _deps(provider))

    assert outcome == FailedOutcome(kind="checks_failed", message=FAILED_MESSAGE, attempts=2)
    assert len(provider.calls) == 2


async def test_an_unreadable_answer_uses_up_the_first_attempt() -> None:
    provider = _provider("not_json.txt", "valid_answer.json")

    outcome = await summon(REQUEST, None, _deps(provider))

    assert isinstance(outcome, PipeOutcome)
    assert outcome.attempts == 2
    feedback = provider.calls[1][0][2]["content"]
    assert "[unreadable_answer]" in feedback


async def test_an_unknown_address_is_fed_back_and_can_be_fixed() -> None:
    provider = _provider("unknown_address.json", "valid_answer.json")

    outcome = await summon(REQUEST, None, _deps(provider))

    assert isinstance(outcome, PipeOutcome)
    assert "[unknown_address]" in provider.calls[1][0][2]["content"]


async def test_a_decline_on_the_first_attempt_is_not_retried() -> None:
    provider = _provider("decline.json")

    outcome = await summon("write me a poem", None, _deps(provider))

    assert isinstance(outcome, DeclinedOutcome)
    assert outcome.attempts == 1
    assert len(provider.calls) == 1


async def test_a_decline_on_the_second_attempt_counts_two_attempts() -> None:
    provider = _provider("invalid_cycle.json", "decline.json")

    outcome = await summon(REQUEST, None, _deps(provider))

    assert isinstance(outcome, DeclinedOutcome)
    assert outcome.attempts == 2


@pytest.mark.parametrize(("kind", "expected"), [("timeout", "timeout"), ("error", "error")])
async def test_a_provider_error_on_the_first_attempt_ends_the_summon(
    kind: str, expected: str
) -> None:
    provider = ScriptedProvider.from_names(kind, {})

    with pytest.raises(MediumError) as caught:
        await summon(REQUEST, None, _deps(provider))

    assert caught.value.kind == expected
    assert len(provider.calls) == 1


async def test_a_provider_error_on_the_retry_ends_the_summon_too() -> None:
    provider = ScriptedProvider.from_names("invalid,error", {})

    with pytest.raises(MediumError) as caught:
        await summon(REQUEST, None, _deps(provider))

    assert caught.value.kind == "error"
    assert len(provider.calls) == 2


async def test_the_second_attempt_only_gets_the_remaining_time() -> None:
    provider = _provider("invalid_cycle.json", "valid_answer.json")

    await summon(REQUEST, None, _deps(provider, timeout_s=30))

    first, second = provider.calls[0][1], provider.calls[1][1]
    assert 0 < second <= first <= 30


class SlowProvider:
    name = "slow"

    def __init__(self, delay_s: float) -> None:
        self.delay_s = delay_s
        self.calls = 0

    def available(self) -> bool:
        return True

    async def complete(self, turns: Sequence[Turn], *, timeout_s: float) -> ProviderReply:
        self.calls += 1
        await asyncio.sleep(self.delay_s)
        text = _text("invalid_cycle.json")
        return ProviderReply(
            content=({"type": "text", "text": text},), text=text, stop_reason="end_turn"
        )


async def test_the_overall_deadline_ends_the_summon_with_a_timeout() -> None:
    provider = SlowProvider(delay_s=0.2)

    with pytest.raises(MediumError) as caught:
        await summon(REQUEST, None, _deps(provider, timeout_s=0.3))

    assert caught.value.kind == "timeout"
    assert provider.calls <= 2
