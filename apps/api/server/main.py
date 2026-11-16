"""FastAPI application factory."""

from __future__ import annotations

import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from slowapi.middleware import SlowAPIMiddleware

from server.errors import register_error_handlers
from server.examples import load_examples
from server.limits import MAX_BODY_BYTES, limiter
from server.middleware import BodySizeLimitMiddleware
from server.routes_pipes import router as pipes_router
from sources.http import FetchContext, GuardedTransport, Resolver, default_resolver

DEFAULT_WEB_ORIGIN = "http://localhost:5173"


def create_app(resolver: Resolver | None = None) -> FastAPI:
    """Build the app. ``resolver`` lets tests replace DNS lookups."""

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncGenerator[None]:
        dns = resolver or default_resolver
        # trust_env=False: environment proxies would bypass the guarded transport.
        async with httpx.AsyncClient(transport=GuardedTransport(dns), trust_env=False) as client:
            app.state.examples = load_examples()
            app.state.fetch_context = FetchContext(client, dns)
            yield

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

    app.add_middleware(SlowAPIMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=[os.environ.get("PHANTOM_WEB_ORIGIN", DEFAULT_WEB_ORIGIN)],
        allow_methods=["GET", "POST"],
        allow_headers=["content-type"],
    )
    app.add_middleware(BodySizeLimitMiddleware, max_bytes=MAX_BODY_BYTES)
    return app


app = create_app()
