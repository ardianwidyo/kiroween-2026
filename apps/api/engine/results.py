"""Run result types and their JSON form. Pure: no I/O."""

from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime
from typing import Any, Literal

from engine.item import Item, format_utc, to_json

NodeStatus = Literal["success", "error", "skipped"]


@dataclass(frozen=True)
class NodeError:
    """A user-facing error: plain English, no internals."""

    code: str
    message: str
    hint: str


@dataclass(frozen=True)
class NodeReport:
    """What happened at one node during one run."""

    status: NodeStatus
    count: int = 0
    preview: list[Item] = field(default_factory=list)
    error: NodeError | None = None
    warnings: list[str] = field(default_factory=list)
    truncated: bool = False
    upstream_errors: list[str] = field(default_factory=list)
    duration_ms: int = 0


@dataclass(frozen=True)
class RunResult:
    output: list[Item]
    nodes: dict[str, NodeReport]
    duration_ms: int
    started_at: datetime


def report_to_json(report: NodeReport) -> dict[str, Any]:
    body: dict[str, Any] = {
        "status": report.status,
        "count": report.count,
        "preview": [to_json(item) for item in report.preview],
        "warnings": list(report.warnings),
        "truncated": report.truncated,
        "upstreamErrors": list(report.upstream_errors),
        "durationMs": report.duration_ms,
    }
    if report.error is not None:
        body["error"] = {
            "code": report.error.code,
            "message": report.error.message,
            "hint": report.error.hint,
        }
    return body


def run_result_to_json(result: RunResult) -> dict[str, Any]:
    return {
        "output": [to_json(item) for item in result.output],
        "nodes": {node_id: report_to_json(report) for node_id, report in result.nodes.items()},
        "durationMs": result.duration_ms,
        "startedAt": format_utc(result.started_at),
    }
