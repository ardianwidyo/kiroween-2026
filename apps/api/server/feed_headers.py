"""Headers every answer of the two public feed routes carries (contracts/feeds.md).

It wraps the whole app so that answers made elsewhere (a 429 from the rate limiter, a 500)
carry them too. Feeds are open to any origin and are not meant to be indexed.
"""

from __future__ import annotations

import re
from typing import Final

from starlette.datastructures import MutableHeaders
from starlette.types import ASGIApp, Message, Receive, Scope, Send

FEED_PATH: Final = re.compile(r"^/p/[^/]+\.(json|rss)$")
CACHE_OK: Final = "public, max-age=60"
CACHE_ERROR: Final = "no-store"


class FeedHeadersMiddleware:
    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http" or not FEED_PATH.match(scope["path"]):
            await self.app(scope, receive, send)
            return

        async def with_headers(message: Message) -> None:
            if message["type"] == "http.response.start":
                headers = MutableHeaders(scope=message)
                headers["Access-Control-Allow-Origin"] = "*"
                headers["X-Robots-Tag"] = "noindex"
                headers["X-Content-Type-Options"] = "nosniff"
                headers["Referrer-Policy"] = "no-referrer"
                headers["Cache-Control"] = CACHE_OK if message["status"] == 200 else CACHE_ERROR
            await send(message)

        await self.app(scope, receive, with_headers)
