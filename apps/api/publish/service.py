"""Publishing a pipe, and opening one later (spec 004, FR-001..FR-006)."""

from __future__ import annotations

import asyncio
import copy
import json
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Any, Final

from engine.source_types import SourceFetcher
from engine.validate import ValidationIssue, issue_to_json, validate_pipe
from publish.ids import hash_key, is_valid_id, new_manage_key, new_pipe_id, verify_key
from publish.snapshot import Snapshot, produce_snapshot
from publish.snapshot_cache import SnapshotCache
from publish.store import DuplicateId, PublishedRecord, PublishedStore

MAX_PIPE_BYTES: Final = 256 * 1024
MAX_ID_ATTEMPTS: Final = 5
NO_SOURCE_MESSAGE: Final = "A pipe needs at least one source to have anything to share."


class PublishRefused(Exception):
    """The pipe cannot be published; ``issues`` says why, in the engine's JSON shape."""

    def __init__(self, issues: list[dict[str, Any]]) -> None:
        super().__init__("pipe refused")
        self.issues = issues


class PipeTooLarge(Exception):
    """The pipe document is above ``MAX_PIPE_BYTES``."""


class InvalidManageKey(Exception):
    """No key, a wrong key, an unknown id and a malformed id are all this one refusal."""


@dataclass(frozen=True)
class Published:
    id: str
    manage_key: str  # shown once; only its digest is stored
    created_at: datetime


def _utc_now() -> datetime:
    return datetime.now(UTC)


def _has_source(document: Mapping[str, Any]) -> bool:
    nodes = document.get("nodes")
    if not isinstance(nodes, list):
        return False
    return any(
        isinstance(node, Mapping) and str(node.get("type", "")).startswith("source.")
        for node in nodes
    )


class PublishService:
    def __init__(
        self,
        store: PublishedStore,
        cache: SnapshotCache,
        sources: Mapping[str, SourceFetcher],
        context: Any,
        clock: Callable[[], datetime] = _utc_now,
    ) -> None:
        self._store = store
        self._cache = cache
        self._sources = sources
        self._context = context
        self._clock = clock

    async def check(self, document: Any) -> None:
        """Raise ``PipeTooLarge`` or ``PublishRefused`` unless the pipe may be published."""
        try:
            size = len(json.dumps(document).encode("utf-8"))
        except (TypeError, ValueError, RecursionError) as exc:
            unreadable = [{"code": "schema", "message": "This pipe could not be read"}]
            raise PublishRefused(unreadable) from exc
        if size > MAX_PIPE_BYTES:
            raise PipeTooLarge

        # First: without a source the engine's own complaints (an output with no input) would hide
        # the real reason. Only when the nodes are a list; otherwise the engine reports the shape.
        has_node_list = isinstance(document, Mapping) and isinstance(document.get("nodes"), list)
        if has_node_list and not _has_source(document):
            raise PublishRefused([issue_to_json(ValidationIssue("no_source", NO_SOURCE_MESSAGE))])
        found: list[ValidationIssue] = await asyncio.to_thread(validate_pipe, document)
        if found:
            raise PublishRefused([issue_to_json(issue) for issue in found])

    async def publish(self, document: Any) -> Published:
        await self.check(document)
        now = self._clock()
        key = new_manage_key()
        key_hash = hash_key(key)
        stored = copy.deepcopy(document)

        for _ in range(MAX_ID_ATTEMPTS):
            pipe_id = new_pipe_id()
            record = PublishedRecord(
                id=pipe_id,
                pipe=stored,
                key_hash=key_hash,
                version=1,
                created_at=now,
                updated_at=now,
                last_opened_at=now,
            )
            try:
                await self._store.insert(record)
            except DuplicateId:
                continue
            return Published(id=pipe_id, manage_key=key, created_at=now)
        raise DuplicateId

    async def open(self, pipe_id: str) -> PublishedRecord | None:
        """The record, or None for an id that is malformed or not there. Refreshes its use time."""
        if not is_valid_id(pipe_id):
            return None
        record = await self._store.get(pipe_id)
        if record is None:
            return None
        await self._store.touch(pipe_id, self._clock())
        return record

    async def snapshot_of(self, record: PublishedRecord) -> Snapshot:
        async def produce() -> Snapshot:
            return await produce_snapshot(record.pipe, self._sources, self._context, self._clock())

        return await self._cache.get(record.id, record.version, produce)

    async def _authorize(self, pipe_id: str, key: str | None) -> PublishedRecord:
        """The record the key opens. The key is compared even when there is no such pipe, so the
        time taken does not tell whether an id exists."""
        record = await self._store.get(pipe_id) if is_valid_id(pipe_id) else None
        matches = verify_key(key or "", record.key_hash if record is not None else None)
        if record is None or not matches:
            raise InvalidManageKey
        return record

    async def update(self, pipe_id: str, key: str | None, document: Any) -> PublishedRecord:
        """Replace the pipe in place (same id, same links). The key is checked first."""
        await self._authorize(pipe_id, key)
        await self.check(document)
        version = await self._store.update(pipe_id, copy.deepcopy(document), self._clock())
        if version is None:  # unpublished between the check and the write
            raise InvalidManageKey
        self._cache.drop(pipe_id)
        record = await self._store.get(pipe_id)
        if record is None:
            raise InvalidManageKey
        return record

    async def unpublish(self, pipe_id: str, key: str | None) -> None:
        await self._authorize(pipe_id, key)
        await self._store.delete(pipe_id)
        self._cache.drop(pipe_id)
