"""Claude on the first-party Anthropic API: the fallback provider."""

from __future__ import annotations

from typing import Any

from anthropic import AsyncAnthropic

from medium.providers._request import SdkProvider


class AnthropicApiProvider(SdkProvider):
    name = "anthropic"
    default_model = "claude-opus-5-5"

    def available(self) -> bool:
        return bool(self._env.get("ANTHROPIC_API_KEY"))

    def _make_client(self) -> Any:
        return AsyncAnthropic(api_key=self._env.get("ANTHROPIC_API_KEY"), max_retries=0)
