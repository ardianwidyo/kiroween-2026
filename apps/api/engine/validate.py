"""Pre-run validation of a pipe document.

Pure: no network. Never raises on JSON input. Every problem is reported in one pass, so
that the editor (or the AI medium) can fix them together.
"""

from __future__ import annotations

import copy
import json
import os
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from functools import lru_cache
from pathlib import Path
from typing import Any, Final

import re2
from jsonschema import Draft202012Validator
from jsonschema.exceptions import ValidationError, best_match

from engine.dates import is_relative_bound, parse_bound
from engine.graph import find_cycle_in

REPO_ROOT = Path(__file__).resolve().parents[3]
DEFAULT_SCHEMA_PATH = REPO_ROOT / "packages" / "pipe-schema" / "pipe.schema.json"

MAX_REGEX_LENGTH: Final = 500
# Every source is fetched at once; a cap keeps one run from fanning out to many hosts.
MAX_SOURCES: Final = 10
# Only used to compare two bounds with each other, never to decide a real run.
_REFERENCE_NOW: Final = datetime(2000, 1, 1, tzinfo=UTC)

NODE_DEFS: Final = {
    "source.feed": "SourceFeedNode",
    "source.json": "SourceJsonNode",
    "source.csv": "SourceCsvNode",
    "filter": "FilterNode",
    "sort": "SortNode",
    "dedupe": "DedupeNode",
    "limit": "LimitNode",
    "map": "MapNode",
    "merge": "MergeNode",
    "output": "OutputNode",
}


@dataclass(frozen=True)
class ValidationIssue:
    """One problem found before running. ``code`` is stable; ``message`` is for people."""

    code: str
    message: str
    node_id: str | None = None
    edge: tuple[str, str] | None = None
    path: str | None = None


def issue_to_json(issue: ValidationIssue) -> dict[str, Any]:
    body: dict[str, Any] = {"code": issue.code, "message": issue.message}
    if issue.node_id is not None:
        body["nodeId"] = issue.node_id
    if issue.edge is not None:
        body["edge"] = {"from": issue.edge[0], "to": issue.edge[1]}
    if issue.path is not None:
        body["path"] = issue.path
    return body


@lru_cache(maxsize=1)
def load_schema() -> dict[str, Any]:
    path = Path(os.environ.get("PHANTOM_SCHEMA_PATH", DEFAULT_SCHEMA_PATH))
    return json.loads(path.read_text(encoding="utf-8"))  # type: ignore[no-any-return]


@lru_cache(maxsize=1)
def _validators() -> tuple[Draft202012Validator, dict[str, Draft202012Validator]]:
    """An envelope validator (nodes only checked to be objects) and one per node type.

    Checking each node against only its own type keeps messages readable: a single
    ``oneOf`` over all node types would only say "not valid under any of the given schemas".
    """
    schema = load_schema()
    envelope = copy.deepcopy(schema)
    envelope["properties"]["nodes"]["items"] = {"type": "object"}
    per_node = {
        node_type: Draft202012Validator(
            {"$schema": schema["$schema"], "$ref": f"#/$defs/{name}", "$defs": schema["$defs"]}
        )
        for node_type, name in NODE_DEFS.items()
    }
    return Draft202012Validator(envelope), per_node


def _pointer(parts: Any) -> str:
    return "/" + "/".join(str(part) for part in parts)


def _readable(error: ValidationError) -> ValidationError:
    if error.validator in ("oneOf", "anyOf") and error.context:
        return best_match(error.context) or error
    return error


# --- structure ---------------------------------------------------------------------


def _envelope_issues(document: Any) -> list[ValidationIssue]:
    envelope, _ = _validators()
    issues = []
    for error in envelope.iter_errors(document):
        path = _pointer(error.absolute_path)
        where = f" (at {path})" if error.absolute_path else ""
        issues.append(ValidationIssue("schema", error.message + where, path=path))
    return issues


def _node_issues(index: int, node: Any) -> list[ValidationIssue]:
    base = f"/nodes/{index}"
    if not isinstance(node, dict):
        return [ValidationIssue("schema", f"Node #{index + 1} must be an object", path=base)]
    node_id = node.get("id") if isinstance(node.get("id"), str) else None
    name = node_id or f"#{index + 1}"
    node_type = node.get("type")
    if node_type not in NODE_DEFS:
        allowed = ", ".join(NODE_DEFS)
        message = f"Node '{name}' has an unknown type {node_type!r}. Allowed types: {allowed}"
        return [ValidationIssue("schema", message, node_id=node_id, path=f"{base}/type")]

    _, per_node = _validators()
    issues: list[ValidationIssue] = []
    seen: set[tuple[str, str]] = set()
    for raw in per_node[node_type].iter_errors(node):
        error = _readable(raw)
        relative = list(error.absolute_path)
        if _is_regex_length_error(node, error, relative):
            continue  # reported as invalid_regex instead
        path = base + _pointer(relative) if relative else base
        where = f" ({'/'.join(str(p) for p in relative)})" if relative else ""
        message = f"Node '{name}': {error.message}{where}"
        if (path, message) not in seen:
            seen.add((path, message))
            issues.append(ValidationIssue("schema", message, node_id=node_id, path=path))
    return issues


def _is_regex_length_error(
    node: dict[str, Any], error: ValidationError, relative: list[Any]
) -> bool:
    config = node.get("config")
    return (
        error.validator == "maxLength"
        and relative == ["config", "value"]
        and isinstance(config, dict)
        and config.get("op") == "regex"
    )


def _structure_issues(document: Any) -> list[ValidationIssue]:
    issues = _envelope_issues(document)
    if isinstance(document, dict) and isinstance(document.get("nodes"), list):
        for index, node in enumerate(document["nodes"]):
            issues.extend(_node_issues(index, node))
    return issues


# --- graph and settings ------------------------------------------------------------


def _nodes_and_edges(document: Any) -> tuple[list[dict[str, Any]], list[tuple[str, str]]]:
    if not isinstance(document, dict):
        return [], []
    raw_nodes = document.get("nodes")
    raw_edges = document.get("edges")
    nodes = [
        n
        for n in (raw_nodes if isinstance(raw_nodes, list) else [])
        if isinstance(n, dict) and isinstance(n.get("id"), str) and isinstance(n.get("type"), str)
    ]
    edges = [
        (e["from"], e["to"])
        for e in (raw_edges if isinstance(raw_edges, list) else [])
        if isinstance(e, dict) and isinstance(e.get("from"), str) and isinstance(e.get("to"), str)
    ]
    return nodes, edges


def _edge_issues(
    ids: set[str], edges: list[tuple[str, str]]
) -> tuple[list[ValidationIssue], list[tuple[str, str]]]:
    """Per-edge problems, plus the clean edges (known ends, no loops, no repeats)."""
    issues: list[ValidationIssue] = []
    clean: list[tuple[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for source, target in edges:
        missing = [end for end in (source, target) if end not in ids]
        for end in missing:
            message = f"Connection {source} -> {target} points at '{end}', which does not exist"
            issues.append(
                ValidationIssue("unknown_node", message, node_id=end, edge=(source, target))
            )
        if missing:
            continue
        if source == target:
            message = f"Node '{source}' is connected to itself"
            issues.append(
                ValidationIssue("self_loop", message, node_id=source, edge=(source, target))
            )
        elif (source, target) in seen:
            message = f"The connection {source} -> {target} appears more than once"
            issues.append(ValidationIssue("duplicate_edge", message, edge=(source, target)))
        else:
            seen.add((source, target))
            clean.append((source, target))
    return issues, clean


def _arity_problem(node_id: str, node_type: str, count: int) -> str | None:
    """Describe a wrong number of inputs, or None when the count is fine."""
    if node_type.startswith("source."):
        return f"Source '{node_id}' cannot have inputs, but it has {count}" if count else None
    if node_type == "merge":
        if count >= 2:
            return None
        return f"Merge '{node_id}' needs at least 2 inputs, but it has {count}"
    if node_type in NODE_DEFS and count != 1:
        return f"Node '{node_id}' ({node_type}) needs exactly 1 input, but it has {count}"
    return None


def _arity_issues(
    nodes: list[dict[str, Any]], clean: list[tuple[str, str]]
) -> list[ValidationIssue]:
    incoming = Counter(target for _, target in clean)
    issues = []
    for node in nodes:
        problem = _arity_problem(node["id"], node["type"], incoming[node["id"]])
        if problem:
            issues.append(ValidationIssue("arity", problem, node_id=node["id"]))
    return issues


def _setting_issues(node: dict[str, Any]) -> list[ValidationIssue]:
    config = node.get("config")
    if node["type"] != "filter" or not isinstance(config, dict):
        return []
    node_id = node["id"]
    issues = []
    pattern = config.get("value")
    if config.get("op") == "regex" and isinstance(pattern, str):
        issues.extend(_regex_issues(node_id, pattern))
    if config.get("op") == "dateBetween":
        issues.extend(_date_issues(node_id, config))
    return issues


def _re2_detail(error: re2.error) -> str:
    """The RE2 reason as text (the binding reports it as bytes)."""
    reason = error.args[0] if error.args else ""
    return reason.decode("utf-8", "replace") if isinstance(reason, bytes) else str(reason)


def _regex_issues(node_id: str, pattern: str) -> list[ValidationIssue]:
    if len(pattern) > MAX_REGEX_LENGTH:
        message = f"Node '{node_id}': the pattern is longer than {MAX_REGEX_LENGTH} characters"
        return [ValidationIssue("invalid_regex", message, node_id=node_id)]
    try:
        re2.compile(pattern)
    except re2.error as exc:
        detail = _re2_detail(exc)
        message = f"Node '{node_id}': the pattern is not a valid RE2 regular expression ({detail})"
        return [ValidationIssue("invalid_regex", message, node_id=node_id)]
    return []


def _date_issues(node_id: str, config: dict[str, Any]) -> list[ValidationIssue]:
    issues: list[ValidationIssue] = []
    parsed: dict[str, datetime] = {}
    for key in ("from", "to"):
        value = config.get(key)
        if not isinstance(value, str):
            continue
        try:
            parsed[key] = parse_bound(value, _REFERENCE_NOW)
        except ValueError:
            message = (
                f"Node '{node_id}': '{key}' ({value!r}) must be an ISO 8601 date-time "
                "or a duration such as '-P3D'"
            )
            issues.append(ValidationIssue("invalid_date", message, node_id=node_id))
    if len(parsed) == 2:
        same_kind = is_relative_bound(config["from"]) == is_relative_bound(config["to"])
        if same_kind and parsed["from"] > parsed["to"]:
            message = f"Node '{node_id}': 'from' must not be later than 'to'"
            issues.append(ValidationIssue("invalid_date", message, node_id=node_id))
    return issues


def _graph_issues(document: Any) -> list[ValidationIssue]:
    nodes, edges = _nodes_and_edges(document)
    issues: list[ValidationIssue] = []
    counts = Counter(node["id"] for node in nodes)
    for node_id, count in counts.items():
        if count > 1:
            message = f"{count} nodes are named '{node_id}'; names must be unique"
            issues.append(ValidationIssue("duplicate_node", message, node_id=node_id))

    unique = list({node["id"]: node for node in reversed(nodes)}.values())[::-1]
    edge_issues, clean = _edge_issues(set(counts), edges)
    issues.extend(edge_issues)

    cycle = find_cycle_in([node["id"] for node in unique], clean)
    if cycle is not None:
        message = "Nodes form a loop: " + " -> ".join([*cycle, cycle[0]])
        issues.append(ValidationIssue("cycle", message, node_id=cycle[0]))

    issues.extend(_arity_issues(unique, clean))
    source_count = sum(1 for node in unique if node["type"].startswith("source."))
    if source_count > MAX_SOURCES:
        message = f"A pipe can have at most {MAX_SOURCES} sources, but this one has {source_count}"
        issues.append(ValidationIssue("too_many_sources", message))
    outputs = sum(1 for node in nodes if node["type"] == "output")
    if outputs != 1:
        message = f"A pipe needs exactly one output node, but this one has {outputs}"
        issues.append(ValidationIssue("output_count", message))
    for node in nodes:
        issues.extend(_setting_issues(node))
    return issues


def validate_pipe(document: Mapping[str, Any] | Any) -> list[ValidationIssue]:
    """Return every problem found in ``document`` (an empty list when it is valid)."""
    try:
        return _structure_issues(document) + _graph_issues(document)
    except RecursionError:
        return [ValidationIssue("schema", "This pipe is nested too deeply to read")]
