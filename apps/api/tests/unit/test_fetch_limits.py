"""A global cap on in-flight fetches, so one burst of runs cannot exhaust memory."""

import asyncio

import httpx
import pytest

from sources.http import safe_get

PUBLIC = "93.184.216.34"


async def public_resolver(_host: str) -> list[str]:
    return [PUBLIC]


@pytest.fixture
async def client():
    async with httpx.AsyncClient() as c:
        yield c


async def test_at_most_n_fetches_are_in_flight_at_once(client, mock_network):
    active = 0
    peak = 0

    async def slow(_request):
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        await asyncio.sleep(0.05)
        active -= 1
        return httpx.Response(200, content=b"ok")

    mock_network.get(host="example.com").mock(side_effect=slow)
    limiter = asyncio.Semaphore(2)

    await asyncio.gather(
        *(
            safe_get(
                f"https://example.com/{i}",
                client=client,
                resolver=public_resolver,
                limiter=limiter,
            )
            for i in range(8)
        )
    )

    assert peak == 2


async def test_the_slot_is_released_when_a_fetch_fails(client, mock_network):
    mock_network.get("https://example.com/bad").respond(500)
    limiter = asyncio.Semaphore(1)

    for _ in range(3):
        with pytest.raises(Exception, match="500"):
            await safe_get(
                "https://example.com/bad", client=client, resolver=public_resolver, limiter=limiter
            )

    assert not limiter.locked()
