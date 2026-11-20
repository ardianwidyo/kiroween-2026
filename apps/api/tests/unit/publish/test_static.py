"""Serving the built web app (research R13)."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from server.main import create_app

INDEX = "<!doctype html><title>Phantom Pipes</title>"
OFF = {"PHANTOM_MEDIUM_PROVIDER": "off"}


@pytest.fixture
def dist(tmp_path: Path) -> Path:
    folder = tmp_path / "dist"
    (folder / "assets").mkdir(parents=True)
    (folder / "index.html").write_text(INDEX, encoding="utf-8")
    (folder / "assets" / "app.js").write_text("console.log('x')", encoding="utf-8")
    (tmp_path / "secret.txt").write_text("secret", encoding="utf-8")
    return folder


@pytest.fixture
def client(public_resolver: Any, dist: Path) -> Iterator[TestClient]:
    with TestClient(create_app(resolver=public_resolver, medium_env=OFF, web_dist=dist)) as c:
        yield c


def test_the_root_and_a_share_path_return_the_index(client: TestClient) -> None:
    assert client.get("/").text == INDEX
    assert client.get("/p/a2b3c4d5e6f7").text == INDEX


def test_an_asset_is_served_as_the_file(client: TestClient) -> None:
    response = client.get("/assets/app.js")

    assert response.status_code == 200 and response.text == "console.log('x')"


def test_a_missing_asset_is_a_404_not_the_index(client: TestClient) -> None:
    assert client.get("/assets/missing.js").status_code == 404


def test_an_unknown_api_path_is_still_the_json_404(client: TestClient) -> None:
    response = client.get("/api/nope")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "not_found"


def test_the_feed_route_still_wins_over_the_catch_all(client: TestClient) -> None:
    response = client.get("/p/a2b3c4d5e6f7.json")

    assert response.status_code == 404
    assert response.json()["error"]["code"] == "pipe_gone"


@pytest.mark.parametrize(
    "path", ["/../secret.txt", "/%2e%2e/secret.txt", "/assets/../../secret.txt"]
)
def test_a_dotdot_path_never_leaves_the_folder(client: TestClient, path: str) -> None:
    response = client.get(path)

    assert "secret" not in response.text


def test_without_a_folder_nothing_is_mounted(public_resolver: Any, tmp_path: Path) -> None:
    app = create_app(resolver=public_resolver, medium_env=OFF, web_dist=tmp_path / "missing")
    with TestClient(app) as client:
        assert client.get("/").status_code == 404
        assert client.get("/p/a2b3c4d5e6f7").status_code == 404
        assert client.get("/api/pipes").status_code == 200
