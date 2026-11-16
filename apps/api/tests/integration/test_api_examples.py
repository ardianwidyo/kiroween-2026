import pytest
from fastapi.testclient import TestClient

from server.main import create_app
from server.routes_pipes import get_now
from tests.integration.helpers import NOW, inline_pipe

HN = "https://hnrss.org/frontpage"
ARXIV = "https://rss.arxiv.org/atom/cs.AI"
QUAKES_DAY = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson"
QUAKES_WEEK = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_week.csv"


@pytest.fixture
def client(public_resolver):
    app = create_app(resolver=public_resolver)
    app.dependency_overrides[get_now] = lambda: NOW
    with TestClient(app) as c:
        yield c


@pytest.fixture
def mock_sources(mock_network, fixtures_dir):
    for url, name in [
        (HN, "hn_frontpage.rss"),
        (ARXIV, "arxiv_cs_ai.atom"),
        (QUAKES_DAY, "usgs_all_day.geojson"),
        (QUAKES_WEEK, "usgs_all_week.csv"),
    ]:
        mock_network.get(url).respond(200, content=(fixtures_dir / name).read_bytes())


def run_example(client, pipe_id):
    response = client.post("/api/pipes/run", json={"pipeId": pipe_id})
    assert response.status_code == 200, response.text
    return response.json()


def test_list_returns_the_three_examples_sorted_by_name(client):
    body = client.get("/api/pipes").json()
    names = [p["name"] for p in body["pipes"]]
    assert len(names) == 3 and names == sorted(names)
    assert all(p["example"] is True and p["nodeCount"] > 0 for p in body["pipes"])
    assert set(body["pipes"][0]) == {"id", "name", "description", "example", "nodeCount"}


def test_get_returns_the_full_document(client):
    body = client.get("/api/pipes/tremors-from-below").json()
    assert body["id"] == "tremors-from-below" and body["nodes"] and body["edges"]


def test_get_unknown_pipe_is_a_themed_404(client):
    response = client.get("/api/pipes/nope")
    assert response.status_code == 404
    assert response.json() == {
        "error": {"code": "not_found", "message": "No pipe named 'nope' haunts this place."}
    }


def test_run_unknown_pipe_id_is_404(client):
    assert client.post("/api/pipes/run", json={"pipeId": "nope"}).status_code == 404


def test_graveyard_shift_ai_news(client, mock_sources):
    body = run_example(client, "graveyard-shift-ai-news")
    links = [item["link"] for item in body["output"]]
    assert len(links) == 6 and len(set(links)) == 6
    dates = [item["published"] for item in body["output"]]
    assert dates == sorted(dates, reverse=True)
    assert all(report["status"] == "success" for report in body["nodes"].values())


def test_tremors_from_below(client, mock_sources):
    body = run_example(client, "tremors-from-below")
    magnitudes = [item["extra"]["magnitude"] for item in body["output"]]
    assert magnitudes == [9.5, 5.8, 4.6, 3.4, 2.1, 1.3]
    assert all(item["extra"]["omen"] == "tremor" for item in body["output"])
    assert "mag" not in body["output"][0]["extra"]


def test_restless_earth_ledger(client, mock_sources):
    body = run_example(client, "restless-earth-ledger")
    titles = [item["title"] for item in body["output"]]
    assert titles == [
        "12 km SW of Sitka, Alaska",
        "40 km E of Anchorage, Alaska",
        "20 km S of Denali, Alaska",
    ]


def test_run_needs_exactly_one_of_pipe_or_pipe_id(client):
    assert client.post("/api/pipes/run", json={}).status_code == 422
    both = client.post("/api/pipes/run", json={"pipe": inline_pipe(), "pipeId": "x"})
    assert both.status_code == 422
