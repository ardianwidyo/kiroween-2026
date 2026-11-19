"""A provider that replays canned answers, so tests never contact a real AI (FR-021)."""

from __future__ import annotations

import json
from collections.abc import Mapping, Sequence
from typing import Final

from medium.providers import ErrorKind, ProviderError, ProviderReply, Turn

CANNED_INVALID: Final = json.dumps(
    {
        "kind": "pipe",
        "pipe": {"schemaVersion": 1, "id": "bad", "nodes": [], "edges": []},
        "leftOut": [],
        "reason": "",
    }
)
CANNED_DECLINE: Final = json.dumps(
    {
        "kind": "decline",
        "reason": (
            "The spirits only speak in pipes. Describe the feeds you want and what to do with them."
        ),
    }
)
CANNED_PROSE: Final = "Sure! Here is a lovely pipe for you."
_ERRORS: Final = ("timeout", "unavailable", "refused", "error")


class ScriptedProvider:
    name = "scripted"

    def __init__(self, script: Sequence[str | ProviderError]) -> None:
        self._script = list(script)
        self.calls: list[tuple[Sequence[Turn], float]] = []

    @classmethod
    def from_names(cls, spec: str, canned: Mapping[str, str]) -> ScriptedProvider:
        """Build a script from names such as ``"invalid,valid"``."""
        table: dict[str, str] = {
            "invalid": CANNED_INVALID,
            "decline": CANNED_DECLINE,
            "not_json": CANNED_PROSE,
            **canned,
        }
        steps: list[str | ProviderError] = []
        for raw in spec.split(","):
            name = raw.strip()
            if not name:
                continue
            if name in _ERRORS:
                kind: ErrorKind = name  # type: ignore[assignment]
                steps.append(ProviderError(kind))
            elif name in table:
                steps.append(table[name])
            else:
                raise ValueError(f"Unknown scripted answer {name!r}")
        return cls(steps)

    def available(self) -> bool:
        return True

    async def complete(self, turns: Sequence[Turn], *, timeout_s: float) -> ProviderReply:
        self.calls.append((turns, timeout_s))
        if len(self.calls) > len(self._script):
            raise AssertionError("The scripted provider was called more than its script allows")
        step = self._script[len(self.calls) - 1]
        if isinstance(step, ProviderError):
            raise step
        return ProviderReply(
            content=({"type": "text", "text": step},), text=step, stop_reason="end_turn"
        )
