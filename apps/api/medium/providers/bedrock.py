"""Claude on Amazon Bedrock through the Anthropic SDK's Mantle client (research R1)."""

from __future__ import annotations

from typing import Any

from anthropic import AsyncAnthropicBedrockMantle

from medium.providers._request import SdkProvider


class BedrockProvider(SdkProvider):
    name = "bedrock"
    default_model = "anthropic.claude-opus-5-5"

    def _region(self) -> str | None:
        return self._env.get("AWS_REGION") or self._env.get("AWS_DEFAULT_REGION")

    def available(self) -> bool:
        return self._region() is not None

    def _make_client(self) -> Any:
        return AsyncAnthropicBedrockMantle(aws_region=self._region(), max_retries=0)
