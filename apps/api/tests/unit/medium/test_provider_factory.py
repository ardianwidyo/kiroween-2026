"""Provider factory: PHANTOM_MEDIUM_PROVIDER picks the implementation."""

from __future__ import annotations

import pytest

from medium.providers import build_provider
from medium.providers.anthropic_api import AnthropicApiProvider
from medium.providers.bedrock import BedrockProvider
from medium.providers.scripted import ScriptedProvider

CANNED = {"valid": '{"kind":"decline","reason":"x"}'}


def test_defaults_to_bedrock() -> None:
    provider = build_provider({}, CANNED, system="s", schema={})

    assert isinstance(provider, BedrockProvider)


@pytest.mark.parametrize(
    ("value", "kind"),
    [
        ("bedrock", BedrockProvider),
        ("anthropic", AnthropicApiProvider),
        ("scripted", ScriptedProvider),
    ],
)
def test_selects_the_named_provider(value: str, kind: type) -> None:
    env = {"PHANTOM_MEDIUM_PROVIDER": value, "PHANTOM_MEDIUM_SCRIPT": "valid"}

    assert isinstance(build_provider(env, CANNED, system="s", schema={}), kind)


def test_off_means_no_provider() -> None:
    assert build_provider({"PHANTOM_MEDIUM_PROVIDER": "off"}, CANNED, system="s", schema={}) is None


def test_an_unknown_value_fails_at_startup_and_names_the_allowed_values() -> None:
    with pytest.raises(ValueError) as caught:
        build_provider({"PHANTOM_MEDIUM_PROVIDER": "telepathy"}, CANNED, system="s", schema={})

    message = str(caught.value)
    assert "telepathy" in message
    for allowed in ("bedrock", "anthropic", "scripted", "off"):
        assert allowed in message
