"""The built-in example pipes: read-only JSON files loaded once at startup."""

from __future__ import annotations

import json
import logging
import os
from pathlib import Path
from typing import Any

from engine.validate import REPO_ROOT, validate_pipe

logger = logging.getLogger("phantom_pipes")

DEFAULT_EXAMPLES_DIR = REPO_ROOT / "packages" / "pipe-schema" / "examples"


class ExampleLoadError(RuntimeError):
    """An example file is missing, unreadable, or does not validate."""


def examples_dir() -> Path:
    return Path(os.environ.get("PHANTOM_EXAMPLES_DIR", DEFAULT_EXAMPLES_DIR))


def load_examples(directory: Path | None = None) -> dict[str, dict[str, Any]]:
    """Read every ``*.json`` pipe in ``directory``, keyed by id. Fails fast on bad files."""
    directory = directory or examples_dir()
    files = sorted(directory.glob("*.json"))
    if not files:
        raise ExampleLoadError(f"No example pipes found in {directory}")
    examples: dict[str, dict[str, Any]] = {}
    for path in files:
        try:
            document = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError) as exc:
            raise ExampleLoadError(f"Cannot read example {path.name}: {exc}") from exc
        issues = validate_pipe(document)
        if issues:
            details = "; ".join(issue.message for issue in issues)
            raise ExampleLoadError(f"Example {path.name} is invalid: {details}")
        examples[document["id"]] = document
    logger.info("Loaded %d example pipes", len(examples))
    return examples


def summarize(document: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": document["id"],
        "name": document["name"],
        "description": document.get("description", ""),
        "example": bool(document.get("example", False)),
        "nodeCount": len(document["nodes"]),
    }
