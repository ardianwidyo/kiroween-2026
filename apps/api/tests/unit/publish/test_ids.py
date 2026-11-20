"""Ids and manage keys: unguessable addresses, keys stored only as digests."""

from __future__ import annotations

import hmac
import re
from unittest.mock import patch

import pytest
from hypothesis import given
from hypothesis import strategies as st

from publish.ids import hash_key, is_valid_id, new_manage_key, new_pipe_id, verify_key

PATTERN = re.compile(r"^[a-z2-7]{12}$")


def test_a_pipe_id_matches_the_pattern() -> None:
    for _ in range(200):
        assert PATTERN.fullmatch(new_pipe_id())


def test_10000_pipe_ids_are_all_different() -> None:
    assert len({new_pipe_id() for _ in range(10_000)}) == 10_000


def test_a_manage_key_is_32_url_safe_characters() -> None:
    key = new_manage_key()

    assert len(key) == 32
    assert re.fullmatch(r"[A-Za-z0-9_-]{32}", key)
    assert new_manage_key() != key


def test_the_digest_is_64_lowercase_hex_characters_and_hides_the_key() -> None:
    key = new_manage_key()
    digest = hash_key(key)

    assert re.fullmatch(r"[0-9a-f]{64}", digest)
    assert key not in digest


@given(key=st.text(), other=st.text())
def test_a_key_verifies_only_against_its_own_digest(key: str, other: str) -> None:
    assert verify_key(key, hash_key(key)) is True
    if other != key:
        assert verify_key(other, hash_key(key)) is False


def test_an_unknown_id_is_false_but_still_costs_a_comparison() -> None:
    with patch("publish.ids.hmac.compare_digest", wraps=hmac.compare_digest) as spy:
        assert verify_key("anything", None) is False

    assert spy.call_count == 1


def test_a_known_id_also_makes_exactly_one_comparison() -> None:
    digest = hash_key("secret")
    with patch("publish.ids.hmac.compare_digest", wraps=hmac.compare_digest) as spy:
        assert verify_key("secret", digest) is True

    assert spy.call_count == 1


@pytest.mark.parametrize("value", ["a2b3c4d5e6f7", "zzzzzzzzzzzz", "222222222222"])
def test_valid_ids_are_accepted(value: str) -> None:
    assert is_valid_id(value) is True


@pytest.mark.parametrize(
    "value",
    [
        "a2b3c4d5e6f7.json",
        "A2B3C4D5E6F7",
        "a2b3c4d5e6f",
        "a2b3c4d5e6f78",
        "../etc/passwd",
        "a2b3c4d5e6f7\n",
        "a2b3c4d5e6f1",  # 1 is not in the alphabet
        "a2b3c4d5e6f0",  # 0 is not in the alphabet
        "",
    ],
)
def test_invalid_ids_are_rejected(value: str) -> None:
    assert is_valid_id(value) is False
