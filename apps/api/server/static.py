"""Serve the built web app from the API process (research R13).

Every ``GET`` that is not under ``/api`` and was not taken by a route (the feeds are routes)
returns ``index.html``, so ``/`` and ``/p/{id}`` both open the app. Files are served from
inside the folder only.
"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse, Response
from starlette.exceptions import HTTPException

API_PREFIX = "api"
ASSET_PREFIX = "assets/"


def web_dist_from(env_value: str | None, default: Path) -> Path | None:
    """The folder to serve: ``PHANTOM_WEB_DIST`` or the default, only when it exists."""
    folder = Path(env_value) if env_value else default
    return folder.resolve() if (folder / "index.html").is_file() else None


def mount_web(app: FastAPI, dist: Path) -> None:
    """Add the catch-all. Call it after the routers: routes added earlier win."""
    root = dist.resolve()
    index = root / "index.html"

    @app.get("/{path:path}", include_in_schema=False)
    async def web(path: str) -> Response:
        if path == API_PREFIX or path.startswith(f"{API_PREFIX}/"):
            raise HTTPException(status_code=404)
        candidate = (root / path).resolve()
        if path and candidate.is_relative_to(root) and candidate.is_file():
            return FileResponse(candidate)
        if path.startswith(ASSET_PREFIX):
            raise HTTPException(status_code=404)
        return FileResponse(index)
