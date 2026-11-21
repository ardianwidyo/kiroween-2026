"""Shared pytest configuration: no real network, deterministic Hypothesis."""

from pathlib import Path

import pytest
import respx
from hypothesis import HealthCheck, settings

from server.limits import limiter

settings.register_profile(
    "ci", max_examples=500, deadline=None, suppress_health_check=[HealthCheck.too_slow]
)
settings.register_profile("dev", max_examples=100, deadline=None)
settings.load_profile("dev")

FIXTURES_DIR = Path(__file__).parent / "fixtures"
PUBLIC_ADDRESS = "93.184.216.34"


@pytest.fixture(autouse=True)
def mock_network(request):
    """Block every real HTTP request; tests must register their own routes.

    Tests marked ``real_network`` talk to a loopback server and opt out.
    """
    if request.node.get_closest_marker("real_network"):
        yield None
        return
    with respx.mock(assert_all_mocked=True, assert_all_called=False) as mock:
        yield mock


@pytest.fixture(autouse=True)
def reset_rate_limits():
    """Rate limits are per client IP and shared by every TestClient."""
    limiter.reset()
    yield


@pytest.fixture
def fixtures_dir() -> Path:
    return FIXTURES_DIR


@pytest.fixture
def public_resolver():
    """A DNS resolver that never touches the network: every host is a public address."""

    async def resolve(_host: str) -> list[str]:
        return [PUBLIC_ADDRESS]

    return resolve


@pytest.fixture(autouse=True)
def isolated_publish_store(tmp_path, monkeypatch):
    """Every test gets its own SQLite file, and never reads a real DATABASE_URL."""
    monkeypatch.setenv("PHANTOM_DB_PATH", str(tmp_path / "phantom.db"))
    monkeypatch.delenv("DATABASE_URL", raising=False)
    monkeypatch.setenv("PHANTOM_WEB_DIST", str(tmp_path / "no-web-dist"))
    monkeypatch.delenv("PHANTOM_PUBLIC_URL", raising=False)
