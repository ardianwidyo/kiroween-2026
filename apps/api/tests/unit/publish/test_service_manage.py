"""PublishService.update / unpublish: only the owner of the key may change a pipe."""

from __future__ import annotations

import json
from datetime import timedelta
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest

from publish.ids import hash_key, verify_key
from publish.service import InvalidManageKey, PublishRefused
from tests.unit.publish.test_service_publish import Harness, harness  # noqa: F401

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures" / "publish"


def _pipe(name: str = "pipe_one_source.json") -> dict[str, Any]:
    return json.loads((FIXTURES / name).read_text(encoding="utf-8"))  # type: ignore[no-any-return]


async def test_update_with_the_right_key_replaces_the_pipe_and_bumps_the_version(
    harness: Harness,  # noqa: F811
) -> None:
    published = await harness.service.publish(_pipe())
    harness.clock.now += timedelta(minutes=10)

    updated = await harness.service.update(
        published.id, published.manage_key, _pipe("pipe_two_sources.json")
    )

    assert updated.version == 2
    assert updated.updated_at == harness.clock.now
    stored = await harness.store.get(published.id)
    assert stored is not None
    assert stored.pipe == _pipe("pipe_two_sources.json")
    assert stored.created_at == published.created_at
    assert stored.key_hash == hash_key(published.manage_key)  # the key is unchanged


async def test_update_drops_the_cached_snapshot(harness: Harness) -> None:  # noqa: F811
    published = await harness.service.publish(_pipe())
    record = await harness.store.get(published.id)
    assert record is not None
    await harness.service.snapshot_of(record)
    assert harness.fetches == 1

    await harness.service.update(published.id, published.manage_key, _pipe())
    fresh = await harness.store.get(published.id)
    assert fresh is not None
    await harness.service.snapshot_of(fresh)

    assert harness.fetches == 2


async def test_update_revalidates_and_a_bad_pipe_changes_nothing(
    harness: Harness,  # noqa: F811
) -> None:
    published = await harness.service.publish(_pipe())
    broken = _pipe()
    broken["edges"].append({"from": "out", "to": "hn"})

    with pytest.raises(PublishRefused):
        await harness.service.update(published.id, published.manage_key, broken)

    stored = await harness.store.get(published.id)
    assert stored is not None and stored.version == 1 and stored.pipe == _pipe()


@pytest.mark.parametrize("key", ["wrong-key", "", None])
async def test_a_wrong_or_missing_key_is_refused_and_the_row_is_unchanged(
    harness: Harness,  # noqa: F811
    key: str | None,
) -> None:
    published = await harness.service.publish(_pipe())

    with pytest.raises(InvalidManageKey):
        await harness.service.update(published.id, key, _pipe("pipe_two_sources.json"))
    with pytest.raises(InvalidManageKey):
        await harness.service.unpublish(published.id, key)

    stored = await harness.store.get(published.id)
    assert stored is not None and stored.version == 1 and stored.pipe == _pipe()


@pytest.mark.parametrize("pipe_id", ["zzzzzzzzzzzz", "NOTVALID123", "../etc/passwd", ""])
async def test_an_unknown_or_malformed_id_is_the_same_refusal(
    harness: Harness,  # noqa: F811
    pipe_id: str,
) -> None:
    with pytest.raises(InvalidManageKey):
        await harness.service.update(pipe_id, "any-key", _pipe())
    with pytest.raises(InvalidManageKey):
        await harness.service.unpublish(pipe_id, "any-key")


async def test_for_an_unknown_id_the_key_is_still_compared_with_a_dummy_digest(
    harness: Harness,  # noqa: F811
) -> None:
    with (
        patch("publish.service.verify_key", wraps=verify_key) as spy,
        pytest.raises(InvalidManageKey),
    ):
        await harness.service.update("zzzzzzzzzzzz", "any-key", _pipe())

    assert spy.call_count == 1
    assert spy.call_args.args == ("any-key", None)


async def test_unpublish_with_the_right_key_deletes_and_drops_the_snapshot(
    harness: Harness,  # noqa: F811
) -> None:
    published = await harness.service.publish(_pipe())
    record = await harness.store.get(published.id)
    assert record is not None
    await harness.service.snapshot_of(record)

    await harness.service.unpublish(published.id, published.manage_key)

    assert await harness.store.get(published.id) is None
    assert await harness.service.open(published.id) is None
    with pytest.raises(InvalidManageKey):  # the key no longer opens anything
        await harness.service.unpublish(published.id, published.manage_key)


async def test_an_update_changes_no_other_pipe(harness: Harness) -> None:  # noqa: F811
    mine = await harness.service.publish(_pipe())
    other = await harness.service.publish(_pipe())

    await harness.service.update(mine.id, mine.manage_key, _pipe("pipe_two_sources.json"))
    with pytest.raises(InvalidManageKey):  # my key does not open the other pipe
        await harness.service.update(other.id, mine.manage_key, _pipe("pipe_two_sources.json"))

    untouched = await harness.store.get(other.id)
    assert untouched is not None and untouched.version == 1 and untouched.pipe == _pipe()
