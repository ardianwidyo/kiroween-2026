"""DNS rebinding: the address that is connected to must be the address that was vetted.

These tests use a real loopback server, so they opt out of the respx network mock.
"""

import asyncio

import httpx
import pytest

from sources.http import BlockedUrl, GuardedBackend, GuardedTransport, safe_get

pytestmark = pytest.mark.real_network

PUBLIC = "93.184.216.34"


async def public_resolver(_host: str) -> list[str]:
    return [PUBLIC]


@pytest.fixture
async def local_server():
    connections = []

    async def handle(reader, writer):
        connections.append(1)
        await reader.readuntil(b"\r\n\r\n")
        writer.write(b"HTTP/1.1 200 OK\r\nContent-Length: 2\r\nConnection: close\r\n\r\nok")
        await writer.drain()
        writer.close()

    server = await asyncio.start_server(handle, "127.0.0.1", 0)
    port = server.sockets[0].getsockname()[1]
    yield port, connections
    server.close()
    await server.wait_closed()


def client_with(transport):
    return httpx.AsyncClient(transport=transport, trust_env=False)


def test_the_transport_really_uses_the_guarded_backend():
    """Canary: fails loudly if an httpx/httpcore upgrade changes how the pool is built."""
    transport = GuardedTransport(public_resolver)
    assert isinstance(transport._pool._network_backend, GuardedBackend)


async def test_a_host_that_turns_private_after_the_first_lookup_is_never_connected(local_server):
    port, connections = local_server

    async def rebinding_resolver(_host: str) -> list[str]:
        return ["127.0.0.1"]  # what DNS says at connect time, after the vetting lookup

    async with client_with(GuardedTransport(rebinding_resolver)) as client:
        with pytest.raises(BlockedUrl):
            # The vetting lookup (public_resolver) passes; the connect-time lookup does not.
            await safe_get(f"http://rebind.test:{port}/", client=client, resolver=public_resolver)

    assert connections == []


async def test_the_connection_goes_to_the_vetted_address_not_to_a_fresh_lookup(local_server):
    port, connections = local_server

    async def to_loopback(_host: str) -> list[str]:
        return ["127.0.0.1"]

    transport = GuardedTransport(to_loopback, is_allowed=lambda _address: True)
    async with client_with(transport) as client:
        # "pinned.test" has no real DNS record: only the resolver can make this work.
        body = await safe_get(
            f"http://pinned.test:{port}/", client=client, resolver=public_resolver
        )

    assert body.content == b"ok" and connections == [1]


async def test_every_resolved_address_must_be_public():
    async def mixed(_host: str) -> list[str]:
        return [PUBLIC, "10.0.0.5"]

    async with client_with(GuardedTransport(mixed)) as client:
        with pytest.raises(BlockedUrl):
            await safe_get("http://mixed.test/", client=client, resolver=public_resolver)
