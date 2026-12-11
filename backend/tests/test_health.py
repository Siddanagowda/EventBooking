from collections.abc import Generator
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient


def test_settings_reads_database_url_from_environment(monkeypatch: pytest.MonkeyPatch) -> None:
    """Settings must read DATABASE_URL from the environment without hardcoded defaults."""
    from app.config import Settings

    expected_url = "postgresql+psycopg://test_user:test_pass@localhost:5435/event_booking"
    monkeypatch.setenv("DATABASE_URL", expected_url)
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-key")

    settings = Settings(_env_file=None)
    assert settings.database_url == expected_url
    assert settings.jwt_secret_key == "test-secret-key"


def test_check_database_connection_succeeds() -> None:
    """Database connectivity helper should verify PostgreSQL responds to SELECT 1."""
    from app.database import check_database_connection

    assert check_database_connection() is True


def test_health_endpoint_returns_ok_when_database_is_reachable() -> None:
    """GET /health returns 200 OK and database status when PostgreSQL is reachable."""
    from app.main import app

    with TestClient(app) as client:
        response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "connected"}


def test_health_endpoint_returns_503_when_database_is_unreachable() -> None:
    """GET /health returns 503 Service Unavailable when database check fails."""
    from app.main import app

    with patch("app.main.check_database_connection", return_value=False):
        with TestClient(app) as client:
            response = client.get("/health")

    assert response.status_code == 503
    assert response.json() == {"status": "error", "database": "disconnected"}
