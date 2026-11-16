"""Run a validated pipe.

Sources run concurrently through injected fetchers; operators are pure and run in
topological order. A failing node becomes a per-node error and never fails the run.
"""

from __future__ import annotations

import asyncio
import logging
import time
from collections.abc import Callable, Mapping
from datetime import datetime
from typing import Any, Final

from engine import messages
from engine.errors import SourceError
from engine.graph import inputs_of, reachable_to_output, topo_order
from engine.item import Item
from engine.operators import OPERATORS
from engine.results import NodeError, NodeReport, RunResult
from engine.schema_models import Pipe
from engine.source_types import RunContext, SourceFetcher, SourceResult

logger = logging.getLogger("phantom_pipes")

PREVIEW_SIZE: Final = 5
SOURCE_TIMEOUT_SECONDS: Final = 10.0
RUN_DEADLINE_SECONDS: Final = 30.0

# A failed fetch is kept as a function of the node's name, so that nodes sharing one fetch
# each get an error message that names themselves.
_Failure = Callable[[str], NodeError]
_FetchOutcome = tuple[SourceResult | _Failure, int]
_SourceOutcome = tuple[SourceResult | NodeError, int]


def _elapsed_ms(started: float) -> int:
    return int((time.perf_counter() - started) * 1000)


def _describe(error: SourceError) -> _Failure:
    """Bind ``error`` now: Python unbinds the name of an `except` variable afterwards."""
    return lambda name: messages.from_source_error(name, error)


async def _fetch(
    node: Any,
    fetcher: SourceFetcher | None,
    context: Any,
    timeout: float,
    pipe_id: str,
) -> _FetchOutcome:
    """Run one source. Always returns an outcome; only cancellation escapes."""
    started = time.perf_counter()
    if fetcher is None:
        logger.error("No fetcher registered for %s (node %s, pipe %s)", node.type, node.id, pipe_id)
        return messages.source_unexpected, _elapsed_ms(started)
    try:
        result = await asyncio.wait_for(fetcher(node.config, context), timeout)
        return result, _elapsed_ms(started)
    except SourceError as exc:
        return _describe(exc), _elapsed_ms(started)
    except TimeoutError:
        return messages.source_timeout, _elapsed_ms(started)
    except Exception:
        logger.exception("Source %s failed unexpectedly (pipe %s)", node.id, pipe_id)
        return messages.source_unexpected, _elapsed_ms(started)


def _source_report(outcome: SourceResult | NodeError, duration_ms: int) -> NodeReport:
    if isinstance(outcome, NodeError):
        return NodeReport(status="error", error=outcome, duration_ms=duration_ms)
    return NodeReport(
        status="success",
        count=len(outcome.items),
        preview=outcome.items[:PREVIEW_SIZE],
        warnings=list(outcome.warnings),
        truncated=outcome.truncated,
        duration_ms=duration_ms,
    )


def _fetch_key(node: Any) -> tuple[str, str]:
    """Two source nodes with the same type and settings share one fetch."""
    return node.type, node.config.model_dump_json()


async def _collect_sources(
    pipe: Pipe,
    order: list[str],
    sources: Mapping[str, SourceFetcher],
    context: Any,
    source_timeout: float,
    run_deadline: float,
) -> dict[str, _SourceOutcome]:
    """Start every distinct source at once and wait for them, up to the run deadline."""
    nodes = {node.id: node for node in pipe.nodes}
    groups: dict[tuple[str, str], list[str]] = {}
    for node_id in order:
        if nodes[node_id].type.startswith("source."):
            groups.setdefault(_fetch_key(nodes[node_id]), []).append(node_id)

    tasks = {
        key: asyncio.create_task(
            _fetch(nodes[ids[0]], sources.get(nodes[ids[0]].type), context, source_timeout, pipe.id)
        )
        for key, ids in groups.items()
    }
    _, pending = (
        await asyncio.wait(tasks.values(), timeout=run_deadline) if tasks else (set(), set())
    )
    for task in pending:
        task.cancel()
    if pending:
        await asyncio.gather(*pending, return_exceptions=True)

    outcomes: dict[str, _SourceOutcome] = {}
    for key, ids in groups.items():
        task = tasks[key]
        outcome, duration_ms = (
            (messages.source_timeout, int(run_deadline * 1000))
            if task in pending
            else task.result()
        )
        for node_id in ids:
            name = nodes[node_id].label or node_id
            resolved = outcome(name) if callable(outcome) else outcome
            outcomes[node_id] = (resolved, duration_ms)
    return outcomes


def _run_operator(
    node: Any, input_lists: list[list[Item]], ctx: RunContext, pipe_id: str
) -> tuple[list[Item] | None, NodeError | None]:
    try:
        return OPERATORS[node.type](input_lists, node.config, ctx), None
    except Exception:
        logger.exception("Step %s failed unexpectedly (pipe %s)", node.id, pipe_id)
        return None, messages.step_unexpected(node.label or node.id)


def _evaluate(
    pipe: Pipe,
    order: list[str],
    needed: set[str],
    source_outcomes: dict[str, _SourceOutcome],
    ctx: RunContext,
) -> tuple[dict[str, NodeReport], dict[str, list[Item]]]:
    """Report on every node and compute each node's items, in topological order."""
    nodes = {node.id: node for node in pipe.nodes}
    reports: dict[str, NodeReport] = {
        node_id: NodeReport(status="skipped") for node_id in nodes if node_id not in needed
    }
    outputs: dict[str, list[Item]] = {}
    for node_id in order:
        node = nodes[node_id]
        if node_id in source_outcomes:
            outcome, duration_ms = source_outcomes[node_id]
            reports[node_id] = _source_report(outcome, duration_ms)
            outputs[node_id] = [] if isinstance(outcome, NodeError) else outcome.items
            continue

        inputs = inputs_of(pipe, node_id)
        upstream = sorted(
            {i for i in inputs if reports[i].status == "error"}
            | {root for i in inputs for root in reports[i].upstream_errors}
        )
        op_started = time.perf_counter()
        items, error = _run_operator(node, [outputs[i] for i in inputs], ctx, pipe.id)
        duration_ms = _elapsed_ms(op_started)
        if items is None:
            reports[node_id] = NodeReport(
                status="error", error=error, upstream_errors=upstream, duration_ms=duration_ms
            )
            outputs[node_id] = []
            continue
        outputs[node_id] = items
        reports[node_id] = NodeReport(
            status="success",
            count=len(items),
            preview=items[:PREVIEW_SIZE],
            upstream_errors=upstream,
            duration_ms=duration_ms,
        )
    return reports, outputs


async def run_pipe(
    pipe: Pipe,
    *,
    sources: Mapping[str, SourceFetcher],
    context: Any,
    now: datetime,
    source_timeout: float = SOURCE_TIMEOUT_SECONDS,
    run_deadline: float = RUN_DEADLINE_SECONDS,
) -> RunResult:
    """Run ``pipe`` and report on every node. Never raises because of a node failure."""
    started = time.perf_counter()
    needed = reachable_to_output(pipe)
    order = topo_order(pipe, needed)
    ctx = RunContext(now=now)

    source_outcomes = await _collect_sources(
        pipe, order, sources, context, source_timeout, run_deadline
    )

    # Operators are CPU-bound, so evaluate them in a worker thread (the loop keeps serving).
    reports, outputs = await asyncio.to_thread(_evaluate, pipe, order, needed, source_outcomes, ctx)

    output_ids = [node.id for node in pipe.nodes if node.type == "output"]
    final = outputs.get(output_ids[0], []) if output_ids else []
    ordered_reports = {node.id: reports[node.id] for node in pipe.nodes}
    return RunResult(
        output=final, nodes=ordered_reports, duration_ms=_elapsed_ms(started), started_at=now
    )
