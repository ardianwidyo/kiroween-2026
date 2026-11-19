"""The one request shape both real providers send, and how their errors are classified."""

from __future__ import annotations

import logging
from collections.abc import Callable, Mapping, Sequence
from typing import Any, Final

import anthropic

from medium.providers import ErrorKind, ProviderError, ProviderReply, Turn

logger = logging.getLogger("phantom_pipes")

MAX_TOKENS: Final = 8000
DEFAULT_EFFORT: Final = "low"


def build_request(
    *,
    model: str,
    system: str,
    schema: dict[str, Any],
    turns: Sequence[Turn],
    timeout_s: float,
    effort: str,
    structured: bool,
) -> dict[str, Any]:
    """Keyword arguments for ``messages.create``. No ``thinking`` (adaptive is the default)."""
    output_config: dict[str, Any] = {"effort": effort}
    if structured:
        output_config["format"] = {"type": "json_schema", "schema": schema}
    return {
        "model": model,
        "max_tokens": MAX_TOKENS,
        "system": [{"type": "text", "text": system, "cache_control": {"type": "ephemeral"}}],
        "messages": list(turns),
        "output_config": output_config,
        "timeout": timeout_s,
    }


def classify(exc: Exception) -> ErrorKind:
    """Map an SDK or network exception to a provider error kind."""
    if isinstance(exc, anthropic.APITimeoutError):
        return "timeout"
    if isinstance(
        exc,
        (
            anthropic.APIConnectionError,
            anthropic.AuthenticationError,
            anthropic.PermissionDeniedError,
        ),
    ):
        return "unavailable"
    if isinstance(exc, anthropic.RateLimitError):
        return "unavailable"
    return "error"


def to_reply(message: Any) -> ProviderReply:
    """Turn an SDK message into a reply. A safety refusal becomes ``ProviderError``."""
    if message.stop_reason == "refusal":
        raise ProviderError("refused")
    blocks = tuple(message.content)
    text = "".join(block.text for block in blocks if getattr(block, "type", None) == "text")
    return ProviderReply(content=blocks, text=text, stop_reason=str(message.stop_reason))


class SdkProvider:
    """Shared logic of the Bedrock and first-party providers. Subclasses make the client."""

    name = "sdk"
    default_model = ""

    def __init__(
        self,
        *,
        system: str,
        schema: dict[str, Any],
        env: Mapping[str, str],
        client_factory: Callable[[], Any] | None = None,
    ) -> None:
        self._system = system
        self._schema = schema
        self._model = env.get("PHANTOM_MEDIUM_MODEL") or self.default_model
        self._effort = env.get("PHANTOM_MEDIUM_EFFORT") or DEFAULT_EFFORT
        self._structured = env.get("PHANTOM_MEDIUM_STRUCTURED", "1") != "0"
        self._env = env
        self._client_factory = client_factory
        self._client: Any = None

    @property
    def model(self) -> str:
        return self._model

    def available(self) -> bool:
        raise NotImplementedError

    def _make_client(self) -> Any:
        raise NotImplementedError

    async def complete(self, turns: Sequence[Turn], *, timeout_s: float) -> ProviderReply:
        request = build_request(
            model=self._model,
            system=self._system,
            schema=self._schema,
            turns=turns,
            timeout_s=timeout_s,
            effort=self._effort,
            structured=self._structured,
        )
        try:
            if self._client is None:
                self._client = (self._client_factory or self._make_client)()
            message = await self._client.messages.create(**request)
        except Exception as exc:
            kind = classify(exc)
            # The class name only: messages can echo request details or credentials.
            logger.warning("Provider %s failed: %s (%s)", self.name, type(exc).__name__, kind)
            raise ProviderError(kind) from None
        return to_reply(message)
