import httpx
import pytest
from fastapi.testclient import TestClient

from server.main import create_app
from server.routes_pipes import get_now
from tests.integration.helpers import NOW, inline_pipe

LEAK_MARKERS = ["Traceback", "httpx", "SourceError", "HttpStatus", ".py", "engine.", "Errno"]


@pytest.fixture
def client(public_resolver):
    app = create_app(resolver=public_resolver)
    app.dependency_overrides[get_now] = lambda: NOW
    with TestClient(app) as c:
        yield c


def run(client, url="https://news.example.org/rss"):
    response = client.post("/api/pipes/run", json={"pipe": inline_pipe(url)})
    assert response.status_code == 200, response.text
    return response


def assert_no_internals(response):
    for marker in LEAK_MARKERS:
        assert marker not in response.text


def test_http_404_is_a_node_error_not_a_failed_request(client, mock_network):
    mock_network.get("https://news.example.org/rss").respond(404)

    response = run(client)

    hn = response.json()["nodes"]["hn"]
    assert hn["status"] == "error"
    assert hn["error"]["code"] == "http_status"
    assert hn["error"]["message"] == "Source 'Tech News' returned 404 Not Found"
    assert hn["error"]["hint"]
    assert response.json()["output"] == []
    assert response.json()["nodes"]["out"]["upstreamErrors"] == ["hn"]
    assert_no_internals(response)


def test_private_address_is_blocked_and_never_requested(client, mock_network):
    response = run(client, "http://169.254.169.254/latest/meta-data/")

    hn = response.json()["nodes"]["hn"]
    assert hn["error"]["code"] == "blocked_url"
    assert mock_network.calls.call_count == 0
    assert_no_internals(response)


def test_html_page_instead_of_a_feed_is_a_parse_error(client, mock_network, fixtures_dir):
    mock_network.get("https://news.example.org/rss").respond(
        200, content=(fixtures_dir / "malformed.html").read_bytes()
    )

    response = run(client)

    hn = response.json()["nodes"]["hn"]
    assert hn["error"]["code"] == "parse_error"
    assert "isn't a valid RSS or Atom feed" in hn["error"]["message"]
    assert_no_internals(response)


def test_connection_failure_hides_the_underlying_error(client, mock_network):
    mock_network.get("https://news.example.org/rss").mock(
        side_effect=httpx.ConnectError("refused at C:/secret/path.py")
    )

    response = run(client)

    assert response.json()["nodes"]["hn"]["error"]["code"] == "fetch_failed"
    assert "secret" not in response.text
    assert_no_internals(response)
