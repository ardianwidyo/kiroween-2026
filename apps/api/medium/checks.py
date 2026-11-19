"""Check an AI answer: envelope, engine rules, address rule, name and description (FR-008)."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from engine.validate import ValidationIssue, validate_pipe
from medium.addresses import check_addresses, extract_urls
from medium.catalog import CatalogEntry
from medium.envelope import DeclineAnswer, PipeAnswer, parse_answer


@dataclass(frozen=True)
class CheckResult:
    """``answer`` is set exactly when ``problems`` is empty."""

    answer: PipeAnswer | DeclineAnswer | None
    problems: tuple[ValidationIssue, ...]


def _rejected(problems: Sequence[ValidationIssue]) -> CheckResult:
    return CheckResult(answer=None, problems=tuple(problems))


def _description_issues(pipe: Mapping[str, Any]) -> list[ValidationIssue]:
    issues = []
    for field in ("name", "description"):
        value = pipe.get(field)
        if not isinstance(value, str) or not value.strip():
            issues.append(
                ValidationIssue(
                    "missing_description",
                    f"The pipe needs a short {field} (it is empty)",
                    path=field,
                )
            )
    return issues


def check_answer(text: str, request: str, catalog: Sequence[CatalogEntry]) -> CheckResult:
    parsed = parse_answer(text)
    if isinstance(parsed, ValidationIssue):
        return _rejected([parsed])
    if isinstance(parsed, DeclineAnswer):
        return CheckResult(answer=parsed, problems=())

    schema_issues = validate_pipe(parsed.pipe)
    if schema_issues:
        return _rejected(schema_issues)

    catalog_urls = frozenset(entry.url for entry in catalog)
    problems = [
        *check_addresses(parsed.pipe, extract_urls(request), catalog_urls),
        *_description_issues(parsed.pipe),
    ]
    return _rejected(problems) if problems else CheckResult(answer=parsed, problems=())
