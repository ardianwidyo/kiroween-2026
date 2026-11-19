"""Interchangeable AI providers for the medium (FR-020).

A provider makes exactly one network request per ``complete`` call and never retries
(the service owns the one allowed retry). Credentials are read by the SDK from the
environment and are never logged.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Final, Literal, Protocol

Turn = dict[str, Any]
ErrorKind = Literal["timeout", "unavailable", "refused", "error"]
PROVIDER_NAMES: Final = ("bedrock", "anthropic", "scripted", "off")
DEFAULT_PROVIDER: Final = "bedrock"


@dataclass(frozen=True)
class ProviderReply:
    content: tuple[Any, ...]  # raw content blocks, echoed back unchanged on the retry
    text: str  # the concatenated text blocks: the JSON envelope
    stop_reason: str


class ProviderError(Exception):
    def __init__(self, kind: ErrorKind) -> None:
        super().__init__(kind)
        self.kind: ErrorKind = kind


class MediumProvider(Protocol):
    name: str

    def available(self) -> bool: ...

    async def complete(self, turns: Sequence[Turn], *, timeout_s: float) -> ProviderReply: ...


def build_provider(
    env: Mapping[str, str],
    canned: Mapping[str, str],
    *,
    system: str,
    schema: dict[str, Any],
) -> MediumProvider | None:
    """Pick the provider named by PHANTOM_MEDIUM_PROVIDER (``None`` for ``off``)."""
    name = env.get("PHANTOM_MEDIUM_PROVIDER", DEFAULT_PROVIDER).strip().lower()
    if name == "off":
        return None
    if name == "bedrock":
        from medium.providers.bedrock import BedrockProvider

        return BedrockProvider(system=system, schema=schema, env=env)
    if name == "anthropic":
        from medium.providers.anthropic_api import AnthropicApiProvider

        return AnthropicApiProvider(system=system, schema=schema, env=env)
    if name == "scripted":
        from medium.providers.scripted import ScriptedProvider

        return ScriptedProvider.from_names(env.get("PHANTOM_MEDIUM_SCRIPT", ""), canned)
    allowed = ", ".join(PROVIDER_NAMES)
    raise ValueError(f"PHANTOM_MEDIUM_PROVIDER={name!r} is not one of: {allowed}")
