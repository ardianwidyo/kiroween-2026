import httpx
import pytest

from sources.http import (
    BlockedUrl,
    FetchedBody,
    FetchFailed,
    FetchTimeout,
    HttpStatus,
    TooLarge,
    safe_get,
)

PUBLIC = "93.184.216.34"


async def resolver(host: str) -> list[str]:
    table = {
        "example.com": [PUBLIC],
        "localhost": ["127.0.0.1"],
        "evil.example": ["10.0.0.5"],
        "mixed.example": [PUBLIC, "192.168.1.9"],
    }
    return table[host]


@pytest.fixture
async def client():
    async with httpx.AsyncClient() as c:
        yield c


async def get(client, url, **kw):
    return await safe_get(url, client=client, resolver=resolver, **kw)


@pytest.mark.parametrize(
    "url",
    [
        "ftp://example.com/x",
        "file:///etc/passwd",
        "http://127.0.0.1/",
        "http://localhost/",
        "http://169.254.169.254/latest/meta-data/",
        "http://10.0.0.5/",
        "http://[::1]/",
        "http://[::ffff:127.0.0.1]/",
        "http://evil.example/",
        "http://mixed.example/",
        "http:///nohost",
    ],
)
async def test_blocked_urls_are_refused_without_a_request(client, mock_network, url):
    with pytest.raises(BlockedUrl):
        await get(client, url)
    assert mock_network.calls.call_count == 0


async def test_successful_fetch_sends_generic_user_agent(client, mock_network):
    route = mock_network.get("https://example.com/feed").respond(
        200, content=b"hello", headers={"content-type": "text/plain"}
    )
    body = await get(client, "https://example.com/feed")
    assert isinstance(body, FetchedBody)
    assert body.content == b"hello" and body.content_type == "text/plain"
    assert body.final_url == "https://example.com/feed"
    assert route.calls.last.request.headers["user-agent"] == "PhantomPipes/0.1"


async def test_redirect_to_private_address_is_blocked(client, mock_network):
    mock_network.get("https://example.com/a").respond(
        302, headers={"location": "http://127.0.0.1/x"}
    )
    with pytest.raises(BlockedUrl):
        await get(client, "https://example.com/a")


async def test_safe_redirect_is_followed(client, mock_network):
    mock_network.get("https://example.com/a").respond(301, headers={"location": "/b"})
    mock_network.get("https://example.com/b").respond(200, content=b"ok")
    body = await get(client, "https://example.com/a")
    assert body.content == b"ok" and body.final_url == "https://example.com/b"


async def test_too_many_redirects(client, mock_network):
    for i in range(6):
        mock_network.get(f"https://example.com/r{i}").respond(
            302, headers={"location": f"/r{i + 1}"}
        )
    with pytest.raises(FetchFailed):
        await get(client, "https://example.com/r0", max_redirects=3)


async def test_body_over_limit_raises_too_large(client, mock_network):
    mock_network.get("https://example.com/big").respond(200, content=b"x" * 1000)
    with pytest.raises(TooLarge):
        await get(client, "https://example.com/big", max_bytes=100)


async def test_timeout(client, mock_network):
    mock_network.get("https://example.com/slow").mock(side_effect=httpx.ReadTimeout("slow"))
    with pytest.raises(FetchTimeout):
        await get(client, "https://example.com/slow")


async def test_http_status_keeps_reason_phrase(client, mock_network):
    mock_network.get("https://example.com/missing").respond(404)
    with pytest.raises(HttpStatus) as err:
        await get(client, "https://example.com/missing")
    assert err.value.status == 404 and "404 Not Found" in err.value.message


async def test_connection_error_becomes_fetch_failed_without_internals(client, mock_network):
    mock_network.get("https://example.com/down").mock(
        side_effect=httpx.ConnectError("boom /secret/path")
    )
    with pytest.raises(FetchFailed) as err:
        await get(client, "https://example.com/down")
    assert "secret" not in err.value.message
