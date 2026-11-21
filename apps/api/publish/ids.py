"""Ids and manage keys (research R2).

A pipe id is 60 random bits in the lowercase base32 alphabet, safe in a URL and free of
characters that could be confused with the `.json` and `.rss` suffixes. A manage key is 192
random bits, shown once; only its SHA-256 digest is kept.
"""

from __future__ import annotations

import hashlib
import hmac
import re
import secrets
from typing import Final

ALPHABET: Final = "abcdefghijklmnopqrstuvwxyz234567"
ID_LENGTH: Final = 12
ID_PATTERN: Final = re.compile(r"[a-z2-7]{12}")
KEY_BYTES: Final = 24


def new_pipe_id() -> str:
    return "".join(secrets.choice(ALPHABET) for _ in range(ID_LENGTH))


def is_valid_id(value: str) -> bool:
    return ID_PATTERN.fullmatch(value) is not None


def new_manage_key() -> str:
    return secrets.token_urlsafe(KEY_BYTES)


def hash_key(key: str) -> str:
    return hashlib.sha256(key.encode("utf-8")).hexdigest()


# A digest to compare against when the id is unknown, so that the time taken does not reveal
# whether an id exists.
_DUMMY_DIGEST: Final = hash_key(secrets.token_urlsafe(KEY_BYTES))


def verify_key(key: str, digest: str | None) -> bool:
    """Constant-time check of a key against a stored digest (``None``: the id is unknown)."""
    candidate = hash_key(key)
    matches = hmac.compare_digest(candidate, digest if digest is not None else _DUMMY_DIGEST)
    return matches and digest is not None
