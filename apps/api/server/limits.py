"""Request limits shared by the HTTP layer."""

from __future__ import annotations

from typing import Final

from slowapi import Limiter
from slowapi.util import get_remote_address

MAX_BODY_BYTES: Final = 256 * 1024
RUN_LIMIT: Final = "20/minute"
VALIDATE_LIMIT: Final = "60/minute"
READ_LIMIT: Final = "120/minute"
SUMMON_LIMIT: Final = "5/minute"
STATUS_LIMIT: Final = "60/minute"
PUBLISH_LIMIT: Final = "10/hour"
FEED_LIMIT: Final = "60/minute"
MANAGE_LIMIT: Final = "30/hour"

limiter = Limiter(key_func=get_remote_address)
