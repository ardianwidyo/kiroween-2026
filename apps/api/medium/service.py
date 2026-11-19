"""The summon service: request in, checked pipe (or decline, or failure) out.

Pure logic around an injected provider: no HTTP, no globals. A summon makes at most two
provider calls: the second one only after the first answer failed the checks, and it is
shown exactly what was wrong. The saved answers and the budget are layered on in the
unavailable-medium story.
"""

from __future__ import annotations

import asyncio
import time
from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any, Final, Literal

from medium.addresses import extract_urls, source_origins
from medium.budget import DEFAULT_DAILY_CAP, DailyBudget
from medium.catalog import CatalogEntry
from medium.checks import CheckResult, check_answer
from medium.envelope import DeclineAnswer, PipeAnswer
from medium.health import ProviderHealth
from medium.prompt import first_turns, retry_turns
from medium.providers import MediumProvider, ProviderError, ProviderReply, Turn
from medium.saved import SavedAnswer, match_saved
from medium.telemetry import log_summon

SUMMON_TIMEOUT_S: Final = 30.0
MAX_ATTEMPTS: Final = 2
FAILED_MESSAGE: Final = (
    "The spirits could not agree on a pipe. Try naming the feeds and steps more plainly."
)


@dataclass(frozen=True)
class SummonDeps:
    provider: MediumProvider | None
    catalog: tuple[CatalogEntry, ...]
    saved: tuple[SavedAnswer, ...]
    timeout_s: float = SUMMON_TIMEOUT_S
    budget: DailyBudget = field(default_factory=lambda: DailyBudget(DEFAULT_DAILY_CAP))
    health: ProviderHealth = field(default_factory=ProviderHealth)


UnavailableReason = Literal["not_configured", "resting", "unreachable"]


def unavailable_reason(deps: SummonDeps) -> UnavailableReason | None:
    """Why live summoning is off right now, or ``None`` when it is on. First rule wins."""
    if deps.provider is None or not deps.provider.available():
        return "not_configured"
    if deps.budget.exhausted():
        return "resting"
    if deps.health.is_unreachable():
        return "unreachable"
    return None


@dataclass(frozen=True)
class PipeOutcome:
    pipe: dict[str, Any]
    name: str
    description: str
    sources: list[dict[str, str]]
    left_out: tuple[str, ...]
    attempts: int
    saved_answer: bool


@dataclass(frozen=True)
class DeclinedOutcome:
    reason: str
    attempts: int


@dataclass(frozen=True)
class FailedOutcome:
    kind: Literal["checks_failed"]
    message: str
    attempts: int


SummonOutcome = PipeOutcome | DeclinedOutcome | FailedOutcome


class MediumError(Exception):
    """The medium could not answer at all. ``kind`` maps to an HTTP error in the route."""

    def __init__(
        self, kind: Literal["timeout", "unavailable", "error"], reason: str | None = None
    ) -> None:
        super().__init__(kind)
        self.kind = kind
        self.reason = reason


def _pipe_outcome(request: str, answer: PipeAnswer, attempts: int, *, saved: bool) -> PipeOutcome:
    pipe = answer.pipe
    return PipeOutcome(
        pipe=pipe,
        name=str(pipe["name"]).strip(),
        description=str(pipe["description"]).strip(),
        sources=source_origins(pipe, extract_urls(request)),
        left_out=answer.left_out,
        attempts=attempts,
        saved_answer=saved,
    )


def _error_for(exc: ProviderError) -> MediumError:
    if exc.kind == "timeout":
        return MediumError("timeout")
    if exc.kind == "unavailable":
        return MediumError("unavailable", "unreachable")
    # A refusal is the model declining one request, not an outage: it is marked so that it
    # does not make the medium read as unreachable.
    return MediumError("error", "refused" if exc.kind == "refused" else None)


def _label(outcome: SummonOutcome) -> tuple[str, str | None]:
    if isinstance(outcome, PipeOutcome):
        if outcome.saved_answer:
            return "saved", None
        return "success_first" if outcome.attempts == 1 else "success_retry", None
    if isinstance(outcome, DeclinedOutcome):
        return "declined", None
    return "failed", outcome.kind


async def _ask(provider: MediumProvider, turns: Sequence[Turn], deadline: float) -> ProviderReply:
    """One provider call with whatever time is left. At most two happen per summon."""
    remaining = deadline - time.monotonic()
    if remaining <= 0:
        raise MediumError("timeout")
    try:
        return await provider.complete(turns, timeout_s=remaining)
    except ProviderError as exc:
        raise _error_for(exc) from None


def _outcome(request: str, result: CheckResult, attempts: int) -> SummonOutcome | None:
    """The outcome for an answer that passed the checks, or ``None`` if it did not."""
    if isinstance(result.answer, PipeAnswer):
        return _pipe_outcome(request, result.answer, attempts, saved=False)
    if isinstance(result.answer, DeclineAnswer):
        return DeclinedOutcome(reason=result.answer.reason, attempts=attempts)
    return None


async def _attempts(request: str, provider: MediumProvider, deps: SummonDeps) -> SummonOutcome:
    deadline = time.monotonic() + deps.timeout_s
    turns = first_turns(request)
    reply = await _ask(provider, turns, deadline)
    result = check_answer(reply.text, request, deps.catalog)
    accepted = _outcome(request, result, 1)
    if accepted is not None:
        return accepted

    retry = retry_turns(turns, reply, result.problems)
    second = await _ask(provider, retry, deadline)
    accepted = _outcome(request, check_answer(second.text, request, deps.catalog), MAX_ATTEMPTS)
    if accepted is not None:
        return accepted
    return FailedOutcome(kind="checks_failed", message=FAILED_MESSAGE, attempts=MAX_ATTEMPTS)


async def _live(request: str, provider: MediumProvider, deps: SummonDeps) -> SummonOutcome:
    """Reserve budget before the first call (never refunded), then ask the provider."""
    if not deps.budget.reserve():
        raise MediumError("unavailable", "resting")
    try:
        async with asyncio.timeout(deps.timeout_s):
            return await _attempts(request, provider, deps)
    except TimeoutError:
        raise MediumError("timeout") from None


def _is_outage(exc: MediumError) -> bool:
    return exc.reason not in ("refused", "resting")


async def _run(
    request: str, example_id: str | None, deps: SummonDeps
) -> tuple[SummonOutcome, str | None]:
    """The outcome, plus why a saved answer was used instead of the provider, if it was."""
    saved = match_saved(deps.saved, request, example_id)
    reason = unavailable_reason(deps)
    provider = deps.provider
    if reason is not None or provider is None:
        if saved is not None:
            return _pipe_outcome(request, saved.answer, 1, saved=True), reason
        raise MediumError("unavailable", reason or "not_configured")
    try:
        return await _live(request, provider, deps), None
    except MediumError as exc:
        if _is_outage(exc):
            deps.health.record_failure()
        if saved is None:
            raise
        return _pipe_outcome(request, saved.answer, 1, saved=True), exc.kind


async def summon(request: str, example_id: str | None, deps: SummonDeps) -> SummonOutcome:
    started = time.monotonic()
    provider = deps.provider
    name = provider.name if provider else "none"
    model = str(getattr(provider, "model", ""))

    def record(outcome: str, attempts: int, failure: str | None, saved: bool = False) -> None:
        log_summon(
            outcome=outcome,
            attempts=attempts,
            duration_ms=round((time.monotonic() - started) * 1000),
            provider=name,
            model=model,
            saved_answer=saved,
            failure_kind=failure,
        )

    try:
        result, fallback = await _run(request, example_id, deps)
    except MediumError as exc:
        record("timed_out" if exc.kind == "timeout" else "provider_error", 0, exc.kind)
        raise
    label, failure = _label(result)
    if label == "saved":
        record(label, 0, fallback, saved=True)
    else:
        record(label, result.attempts, failure)
    return result
