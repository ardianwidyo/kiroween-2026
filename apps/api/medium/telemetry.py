"""One structured log line per summon (FR-027).

The signature takes no request text and no answer text, so they cannot be logged by
accident.
"""

from __future__ import annotations

import logging

logger = logging.getLogger("phantom_pipes")


def log_summon(
    *,
    outcome: str,
    attempts: int,
    duration_ms: int,
    provider: str,
    model: str,
    saved_answer: bool,
    failure_kind: str | None,
) -> None:
    fields = {
        "outcome": outcome,
        "attempts": attempts,
        "duration_ms": duration_ms,
        "provider": provider,
        "model": model,
        "saved_answer": saved_answer,
        "failure_kind": failure_kind,
    }
    logger.info(
        "summon outcome=%s attempts=%d duration_ms=%d provider=%s model=%s saved=%s failure=%s",
        outcome,
        attempts,
        duration_ms,
        provider,
        model,
        saved_answer,
        failure_kind,
        extra={"summon": fields},
    )
