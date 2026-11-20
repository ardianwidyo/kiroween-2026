"""One run of a published pipe, shaped for the feeds and the share page (research R4, R6)."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Final

from engine.item import to_json
from engine.results import run_result_to_json
from engine.runner import run_pipe
from engine.schema_models import Pipe
from engine.source_types import SourceFetcher

MAX_ITEMS: Final = 100


@dataclass(frozen=True)
class Snapshot:
    """The outcome of a run. Temporary: it is kept in memory and never stored."""

    result: dict[str, Any]  # the engine's run result as JSON (per-node reports and output)
    produced_at: datetime
    items: list[dict[str, Any]]  # the output items as JSON, at most MAX_ITEMS
    truncated: bool  # the output had more than MAX_ITEMS items
    failed_sources: list[dict[str, str]]  # {nodeId, label, message} per failed source node
    all_sources_failed: bool  # at least one source, and every source node reported an error


def _failed_sources(pipe: Pipe, result: Any) -> tuple[list[dict[str, str]], bool]:
    sources = [node for node in pipe.nodes if node.type.startswith("source.")]
    failed: list[dict[str, str]] = []
    for node in sources:
        report = result.nodes.get(node.id)
        if report is not None and report.status == "error" and report.error is not None:
            label = getattr(node, "label", None) or node.id
            failed.append({"nodeId": node.id, "label": label, "message": report.error.message})
    return failed, bool(sources) and len(failed) == len(sources)


async def produce_snapshot(
    document: Mapping[str, Any],
    sources: Mapping[str, SourceFetcher],
    context: Any,
    now: datetime,
) -> Snapshot:
    pipe = Pipe.model_validate(document)
    result = await run_pipe(pipe, sources=sources, context=context, now=now)
    failed, all_failed = _failed_sources(pipe, result)
    return Snapshot(
        result=run_result_to_json(result),
        produced_at=now,
        items=[to_json(item) for item in result.output[:MAX_ITEMS]],
        truncated=len(result.output) > MAX_ITEMS,
        failed_sources=failed,
        all_sources_failed=all_failed,
    )
