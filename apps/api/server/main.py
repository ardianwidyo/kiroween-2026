"""FastAPI application factory."""

from __future__ import annotations

import asyncio
import contextlib
import os
from collections.abc import AsyncGenerator, Mapping
from contextlib import asynccontextmanager
from pathlib import Path

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi.middleware import SlowAPIMiddleware

from medium.setup import build_deps
from publish.retention import run_retention
from publish.setup import build_publish
from server.errors import register_error_handlers
from server.examples import load_examples
from server.feed_headers import FeedHeadersMiddleware
from server.limits import MAX_BODY_BYTES, limiter
from server.middleware import BodySizeLimitMiddleware
from server.routes_feeds import router as feeds_router
from server.routes_medium import router as medium_router
from server.routes_pipes import router as pipes_router
from server.routes_publish import router as publish_router
from server.static import mount_web, web_dist_from
from sources import SOURCES
from sources.http import FetchContext, GuardedTransport, Resolver, default_resolver

DEFAULT_WEB_ORIGIN = "http://localhost:5173"
DEFAULT_WEB_DIST = Path(__file__).resolve().parents[2] / "web" / "dist"


def create_app(
    resolver: Resolver | None = None,
    medium_env: Mapping[str, str] | None = None,
    publish_env: Mapping[str, str] | None = None,
    web_dist: Path | None = None,
) -> FastAPI:
    """Build the app. ``resolver`` lets tests replace DNS lookups; ``medium_env`` and
    ``publish_env`` replace the environment the medium and the publish store are configured from."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
        dns = resolver or default_resolver
        # trust_env=False: environment proxies would bypass the guarded transport.
        async with httpx.AsyncClient(transport=GuardedTransport(dns), trust_env=False) as client:
            app.state.examples = load_examples()
            app.state.medium = build_deps(os.environ if medium_env is None else medium_env)
            app.state.fetch_context = FetchContext(client, dns)
            publish = await build_publish(
                os.environ if publish_env is None else publish_env,
                SOURCES,
                app.state.fetch_context,
            )
            app.state.publish = publish
            retention = asyncio.create_task(run_retention(publish.store))
            try:
                yield
            finally:
                retention.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await retention
                await publish.engine.dispose()

    app = FastAPI(
        title="Phantom Pipes",
        docs_url="/api/docs",
        openapi_url="/api/openapi.json",
        redoc_url=None,
        lifespan=lifespan,
    )
    app.state.limiter = limiter
    register_error_handlers(app)
    app.include_router(pipes_router)
    app.include_router(medium_router)
    app.include_router(publish_router)
    app.include_router(feeds_router)
    # After every router: routes added earlier win over the catch-all.
    chosen = str(web_dist) if web_dist is not None else os.environ.get("PHANTOM_WEB_DIST")
    dist = web_dist_from(chosen, DEFAULT_WEB_DIST)
    if dist is not None:
        mount_web(app, dist)

    app.add_middleware(SlowAPIMiddleware)
    app.add_middleware(FeedHeadersMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[os.environ.get("PHANTOM_WEB_ORIGIN", DEFAULT_WEB_ORIGIN)],
        allow_methods=["GET", "POST", "PUT", "DELETE"],
        allow_headers=["content-type", "x-manage-key"],
    )
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=MAX_BODY_BYTES)
    return app


app = create_app()
