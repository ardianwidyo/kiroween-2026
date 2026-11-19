"""Scripted provider: canned answers for tests (FR-021)."""

from __future__ import annotations

import pytest

from medium.providers import ProviderError
from medium.providers.scripted import ScriptedProvider

TURNS = [{"role": "user", "content": "<request>x</request>"}]


async def test_replays_its_script_in_order() -> None:
    provider = ScriptedProvider(["first", "second"])

    one = await provider.complete(TURNS, timeout_s=5)
    two = await provider.complete(TURNS, timeout_s=5)

    assert (one.text, two.text) == ("first", "second")
    assert one.stop_reason == "end_turn"
    assert one.content == ({"type": "text", "text": "first"},)


async def test_records_every_call() -> None:
    provider = ScriptedProvider(["a"])

    await provider.complete(TURNS, timeout_s=7)

    assert provider.calls == [(TURNS, 7)]


@pytest.mark.parametrize("kind", ["timeout", "unavailable", "refused", "error"])
async def test_raises_scripted_provider_errors(kind: str) -> None:
    provider = ScriptedProvider([ProviderError(kind)])  # type: ignore[arg-type]

    with pytest.raises(ProviderError) as caught:
        await provider.complete(TURNS, timeout_s=5)

    assert caught.value.kind == kind


async def test_fails_when_called_more_often_than_scripted() -> None:
    provider = ScriptedProvider(["only"])
    await provider.complete(TURNS, timeout_s=5)

    with pytest.raises(AssertionError, match="more than"):
        await provider.complete(TURNS, timeout_s=5)


def test_is_available_and_named() -> None:
    provider = ScriptedProvider([])

    assert provider.available() is True
    assert provider.name == "scripted"


async def test_builds_a_script_from_names() -> None:
    canned = {"valid": '{"kind":"pipe"}'}
    provider = ScriptedProvider.from_names("invalid, valid ,decline,timeout,not_json", canned)

    texts = []
    for _ in range(3):
        texts.append((await provider.complete(TURNS, timeout_s=5)).text)
    with pytest.raises(ProviderError) as caught:
        await provider.complete(TURNS, timeout_s=5)
    prose = await provider.complete(TURNS, timeout_s=5)

    assert texts[1] == '{"kind":"pipe"}'
    assert '"decline"' in texts[2]
    assert caught.value.kind == "timeout"
    assert not prose.text.startswith("{")


def test_an_unknown_name_is_an_error() -> None:
    with pytest.raises(ValueError, match="telepathy"):
        ScriptedProvider.from_names("telepathy", {})
