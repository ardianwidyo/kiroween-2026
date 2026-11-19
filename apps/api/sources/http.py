"""Safe HTTP fetching: the only place that touches the network.

Every request (and every redirect hop) is checked so that only public http(s)
addresses are fetched, with a size cap and a timeout. The check is made twice: before the
request (for a fast, friendly error) and again at connect time, on the address that is
actually connected to, which closes the DNS rebinding gap between "look up" and "connect".
"""

from __future__ import annotations

import asyncio
import ipaddress
import socket
from collections.abc import Awaitable, Callable, Iterable
from dataclasses import dataclass, field
from typing import Any, Final
from urllib.parse import urljoin, urlsplit

import httpcore
import httpx

from engine.errors import (  # noqa: F401  (re-exported for callers and tests)
    BlockedUrl,
    FetchFailed,
    FetchTimeout,
    HttpStatus,
    ParseError,
    SourceError,
    TooLarge,
)

USER_AGENT: Final = "PhantomPipes/0.1"
DEFAULT_TIMEOUT_SECONDS: Final = 10.0
DEFAULT_MAX_BYTES: Final = 5_000_000
DEFAULT_MAX_REDIRECTS: Final = 3
ALLOWED_SCHEMES: Final = frozenset({"http", "https"})
# At most this many fetches are in flight at once across all requests (memory bound:
# 20 x 5 MB). Fetches beyond it wait, and give up with a timeout like any slow source.
MAX_CONCURRENT_FETCHES: Final = 20

Resolver = Callable[[str], Awaitable[list[str]]]


@dataclass(frozen=True)
class FetchedBody:
    content: bytes
    content_type: str
    final_url: str


@dataclass(frozen=True)
class FetchContext:
    """What a source fetcher needs: an HTTP client, a DNS resolver, and a fetch limiter."""

    client: httpx.AsyncClient
    # Filled in by __post_init__ when left as None.
    resolver: Resolver = None  # type: ignore[assignment]
    limiter: asyncio.Semaphore = field(
        default_factory=lambda: asyncio.Semaphore(MAX_CONCURRENT_FETCHES)
    )

    def __post_init__(self) -> None:
        if self.resolver is None:
            object.__setattr__(self, "resolver", default_resolver)


async def default_resolver(host: str) -> list[str]:
    """Resolve ``host`` to its IP addresses."""
    loop = asyncio.get_running_loop()
    try:
        infos = await loop.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise FetchFailed() from exc
    return [str(info[4][0]) for info in infos]


def _is_public(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped is not None:
        ip = ip.ipv4_mapped
    blocked = (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )
    return ip.is_global and not blocked


class GuardedBackend(httpcore.AsyncNetworkBackend):
    """Connects only to vetted addresses, and connects to the address it vetted.

    It resolves the host itself, refuses unless every address is allowed, and then
    connects to the IP, not to the name, so a DNS answer that changes in between
    cannot redirect the connection to an internal address. TLS still verifies the
    certificate against the original host name.
    """

    def __init__(
        self,
        inner: httpcore.AsyncNetworkBackend,
        resolver: Resolver,
        is_allowed: Callable[[str], bool] = _is_public,
    ) -> None:
        self._inner = inner
        self._resolver = resolver
        self._is_allowed = is_allowed

    async def connect_tcp(
        self,
        host: str,
        port: int,
        timeout: float | None = None,
        local_address: str | None = None,
        socket_options: Iterable[Any] | None = None,
    ) -> httpcore.AsyncNetworkStream:
        try:
            ipaddress.ip_address(host)
            addresses = [host]
        except ValueError:
            addresses = await self._resolver(host)
        if not addresses or not all(self._is_allowed(address) for address in addresses):
            raise BlockedUrl()
        last_error: Exception | None = None
        for address in addresses:
            try:
                return await self._inner.connect_tcp(
                    address,
                    port,
                    timeout=timeout,
                    local_address=local_address,
                    socket_options=socket_options,
                )
            except (httpcore.ConnectError, httpcore.ConnectTimeout) as exc:
                last_error = exc
        raise last_error or BlockedUrl()

    async def connect_unix_socket(
        self,
        path: str,
        timeout: float | None = None,
        socket_options: Iterable[Any] | None = None,
    ) -> httpcore.AsyncNetworkStream:
        raise BlockedUrl()

    async def sleep(self, seconds: float) -> None:
        await self._inner.sleep(seconds)


class GuardedTransport(httpx.AsyncHTTPTransport):
    """An httpx transport whose connections all go through ``GuardedBackend``."""

    def __init__(
        self,
        resolver: Resolver,
        is_allowed: Callable[[str], bool] = _is_public,
        **kwargs: Any,
    ) -> None:
        super().__init__(**kwargs)
        # httpx offers no public hook for the network backend, so replace it on the
        # pool it built. A unit test fails if a library upgrade changes this.
        pool = self._pool
        if not isinstance(pool, httpcore.AsyncConnectionPool):
            raise TypeError("GuardedTransport does not support proxies")
        pool._network_backend = GuardedBackend(pool._network_backend, resolver, is_allowed)


async def check_url(url: str, resolver: Resolver) -> None:
    """Raise BlockedUrl unless ``url`` is http(s) and every resolved address is public."""
    try:
        parts = urlsplit(url)
        host = parts.hostname
    except ValueError as exc:
        raise BlockedUrl() from exc
    if parts.scheme not in ALLOWED_SCHEMES or not host:
        raise BlockedUrl()
    try:
        ipaddress.ip_address(host)
        addresses = [host]
    except ValueError:
        addresses = await resolver(host)
    if not addresses or not all(_is_public(address) for address in addresses):
        raise BlockedUrl()


async def _read_limited(response: httpx.Response, max_bytes: int) -> bytes:
    declared = response.headers.get("content-length")
    if declared and declared.isdigit() and int(declared) > max_bytes:
        raise TooLarge()
    chunks = bytearray()
    async for chunk in response.aiter_bytes():
        chunks.extend(chunk)
        if len(chunks) > max_bytes:
            raise TooLarge()
    return bytes(chunks)


async def safe_get(
    url: str,
    *,
    client: httpx.AsyncClient,
    resolver: Resolver = default_resolver,
    timeout: float = DEFAULT_TIMEOUT_SECONDS,
    max_bytes: int = DEFAULT_MAX_BYTES,
    max_redirects: int = DEFAULT_MAX_REDIRECTS,
    limiter: asyncio.Semaphore | None = None,
) -> FetchedBody:
    """GET ``url`` safely, following at most ``max_redirects`` vetted redirects.

    ``limiter`` bounds how many fetches run at once across the whole process.
    """
    if limiter is None:
        return await _get(url, client, resolver, timeout, max_bytes, max_redirects)
    async with limiter:
        return await _get(url, client, resolver, timeout, max_bytes, max_redirects)


async def _get(
    url: str,
    client: httpx.AsyncClient,
    resolver: Resolver,
    timeout: float,
    max_bytes: int,
    max_redirects: int,
) -> FetchedBody:
    current = url
    for _ in range(max_redirects + 1):
        await check_url(current, resolver)
        try:
            async with client.stream(
                "GET",
                current,
                headers={"User-Agent": USER_AGENT},
                timeout=timeout,
                follow_redirects=False,
            ) as response:
                if response.is_redirect:
                    location = response.headers.get("location")
                    if not location:
                        raise FetchFailed()
                    current = urljoin(current, location)
                    continue
                if response.status_code >= 300:
                    raise HttpStatus(response.status_code)
                content = await _read_limited(response, max_bytes)
                return FetchedBody(
                    content=content,
                    content_type=response.headers.get("content-type", ""),
                    final_url=current,
                )
        except httpx.TimeoutException as exc:
            raise FetchTimeout() from exc
        except httpx.HTTPError as exc:
            raise FetchFailed() from exc
    raise FetchFailed("was redirected too many times")
