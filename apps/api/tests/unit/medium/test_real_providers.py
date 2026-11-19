"""The real providers, with the SDK client mocked: request shape and error mapping."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import anthropic
import httpx2
import pytest

from medium.providers import ProviderError
from medium.providers._request import build_request, classify
from medium.providers.anthropic_api import AnthropicApiProvider
from medium.providers.bedrock import BedrockProvider

SCHEMA = {"type": "object"}
TURNS = [{"role": "user", "content": "<request>x</request>"}]


class FakeMessages:
    def __init__(self, result: Any) -> None:
        self.result = result
        self.requests: list[dict[str, Any]] = []

    async def create(self, **kwargs: Any) -> Any:
        self.requests.append(kwargs)
        if isinstance(self.result, Exception):
            raise self.result
        return self.result


def _message(stop_reason: str = "end_turn", text: str = '{"kind":"decline"}') -> Any:
    block = SimpleNamespace(type="text", text=text)
    return SimpleNamespace(content=[block], stop_reason=stop_reason)


def _provider(kind: type, result: Any, **env: str) -> tuple[Any, FakeMessages]:
    messages = FakeMessages(result)
    client = SimpleNamespace(messages=messages)
    provider = kind(system="SYSTEM", schema=SCHEMA, env=env, client_factory=lambda: client)
    return provider, messages


async def test_the_request_has_one_cached_system_block_and_low_effort() -> None:
    provider, messages = _provider(BedrockProvider, _message())

    await provider.complete(TURNS, timeout_s=12.5)

    request = messages.requests[0]
    assert request["system"] == [
        {"type": "text", "text": "SYSTEM", "cache_control": {"type": "ephemeral"}}
    ]
    assert request["output_config"] == {
        "effort": "low",
        "format": {"type": "json_schema", "schema": SCHEMA},
    }
    assert request["max_tokens"] == 8000
    assert request["timeout"] == 12.5
    assert request["messages"] == TURNS
    assert "thinking" not in request


async def test_structured_output_can_be_turned_off_and_effort_changed() -> None:
    env = {"PHANTOM_MEDIUM_STRUCTURED": "0", "PHANTOM_MEDIUM_EFFORT": "medium"}
    provider, messages = _provider(AnthropicApiProvider, _message(), **env)

    await provider.complete(TURNS, timeout_s=5)

    assert messages.requests[0]["output_config"] == {"effort": "medium"}


async def test_default_models_and_the_override() -> None:
    bedrock, bedrock_messages = _provider(BedrockProvider, _message())
    direct, direct_messages = _provider(AnthropicApiProvider, _message())
    custom, custom_messages = _provider(
        BedrockProvider, _message(), PHANTOM_MEDIUM_MODEL="anthropic.claude-sonnet-5-5"
    )

    for provider in (bedrock, direct, custom):
        await provider.complete(TURNS, timeout_s=5)

    assert bedrock_messages.requests[0]["model"] == "anthropic.claude-opus-5-5"
    assert direct_messages.requests[0]["model"] == "claude-opus-5-5"
    assert custom_messages.requests[0]["model"] == "anthropic.claude-sonnet-5-5"


async def test_the_reply_keeps_the_raw_blocks_and_the_text() -> None:
    provider, _ = _provider(BedrockProvider, _message(text="hello"))

    reply = await provider.complete(TURNS, timeout_s=5)

    assert reply.text == "hello"
    assert reply.stop_reason == "end_turn"
    assert reply.content[0].text == "hello"


async def test_a_refusal_is_a_refused_error() -> None:
    provider, _ = _provider(BedrockProvider, _message(stop_reason="refusal"))

    with pytest.raises(ProviderError) as caught:
        await provider.complete(TURNS, timeout_s=5)

    assert caught.value.kind == "refused"


def _status_error(cls: type, status: int) -> anthropic.APIStatusError:
    request = httpx2.Request("POST", "https://example.invalid")
    response = httpx2.Response(status, request=request)
    return cls("boom", response=response, body=None)  # type: ignore[no-any-return]


def _connection_error() -> anthropic.APIConnectionError:
    return anthropic.APIConnectionError(request=httpx2.Request("POST", "https://example.invalid"))


@pytest.mark.parametrize(
    ("error", "kind"),
    [
        (
            anthropic.APITimeoutError(request=httpx2.Request("POST", "https://example.invalid")),
            "timeout",
        ),
        (_connection_error(), "unavailable"),
        (_status_error(anthropic.AuthenticationError, 401), "unavailable"),
        (_status_error(anthropic.PermissionDeniedError, 403), "unavailable"),
        (_status_error(anthropic.RateLimitError, 429), "unavailable"),
        (_status_error(anthropic.InternalServerError, 500), "error"),
        (_status_error(anthropic.BadRequestError, 400), "error"),
        (RuntimeError("anything else"), "error"),
    ],
)
async def test_sdk_errors_map_to_provider_error_kinds(error: Exception, kind: str) -> None:
    assert classify(error) == kind
    provider, _ = _provider(BedrockProvider, error)

    with pytest.raises(ProviderError) as caught:
        await provider.complete(TURNS, timeout_s=5)

    assert caught.value.kind == kind


async def test_an_error_does_not_carry_the_sdk_message() -> None:
    provider, _ = _provider(BedrockProvider, RuntimeError("secret-token-abc"))

    with pytest.raises(ProviderError) as caught:
        await provider.complete(TURNS, timeout_s=5)

    assert "secret-token-abc" not in str(caught.value)
    assert caught.value.__cause__ is None


def test_the_real_clients_are_built_without_retries() -> None:
    bedrock = BedrockProvider(system="s", schema=SCHEMA, env={"AWS_REGION": "us-east-1"})
    direct = AnthropicApiProvider(system="s", schema=SCHEMA, env={"ANTHROPIC_API_KEY": "k"})

    assert bedrock._make_client().max_retries == 0
    assert direct._make_client().max_retries == 0


def test_availability_follows_the_configuration() -> None:
    assert BedrockProvider(system="s", schema=SCHEMA, env={}).available() is False
    assert BedrockProvider(system="s", schema=SCHEMA, env={"AWS_REGION": "us-east-1"}).available()
    assert AnthropicApiProvider(system="s", schema=SCHEMA, env={}).available() is False
    assert AnthropicApiProvider(
        system="s", schema=SCHEMA, env={"ANTHROPIC_API_KEY": "k"}
    ).available()


def test_build_request_leaves_out_thinking_and_format_when_not_structured() -> None:
    request = build_request(
        model="m",
        system="s",
        schema=SCHEMA,
        turns=TURNS,
        timeout_s=1,
        effort="low",
        structured=False,
    )

    assert "thinking" not in request
    assert "format" not in request["output_config"]
