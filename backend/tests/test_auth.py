"""TDD tests for user registration, login, JWT tokens, and auth dependencies."""

from collections.abc import Generator
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.models import User, UserRole


def _register_user(
    client: TestClient,
    *,
    name: str = "Alice User",
    email: str = "alice@example.com",
    password: str = "StrongPass123!",
    extra: dict[str, object] | None = None,
):
    payload: dict[str, object] = {
        "name": name,
        "email": email,
        "password": password,
    }
    if extra:
        payload.update(extra)
    return client.post("/api/auth/register", json=payload)


def test_register_user_success(client: TestClient, db_session: Session) -> None:
    """POST /api/auth/register creates a normal user and hides password fields."""
    response = _register_user(client)

    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Alice User"
    assert data["email"] == "alice@example.com"
    assert data["role"] == UserRole.USER.value
    assert isinstance(data["id"], int)
    assert "password" not in data
    assert "hashed_password" not in data

    db_user = db_session.scalar(select(User).where(User.email == "alice@example.com"))
    assert db_user is not None
    assert db_user.role == UserRole.USER.value


def test_register_ignores_admin_role_escalation_attempt(
    client: TestClient, db_session: Session
) -> None:
    """Public registration must never grant admin role even if requested."""
    response = _register_user(
        client,
        email="escalate@example.com",
        extra={"role": "admin"},
    )

    assert response.status_code == 201
    assert response.json()["role"] == UserRole.USER.value

    db_user = db_session.scalar(select(User).where(User.email == "escalate@example.com"))
    assert db_user is not None
    assert db_user.role == UserRole.USER.value


def test_register_rejects_duplicate_email(client: TestClient) -> None:
    """Duplicate email registration (case-insensitive) returns 409 Conflict."""
    first = _register_user(client, email="dup@example.com")
    assert first.status_code == 201

    second = _register_user(client, email="DUP@Example.com")
    assert second.status_code == 409
    assert "email" in second.json()["detail"].lower()


@pytest.mark.parametrize(
    "payload",
    [
        {"name": "", "email": "valid@example.com", "password": "StrongPass123!"},
        {"name": "   ", "email": "valid@example.com", "password": "StrongPass123!"},
        {"name": "Valid", "email": "not-an-email", "password": "StrongPass123!"},
        {"name": "Valid", "email": "valid@example.com", "password": "short"},
        {"name": "Valid", "email": "valid@example.com"},
    ],
)
def test_register_rejects_invalid_data(client: TestClient, payload: dict[str, str]) -> None:
    """Invalid registration payloads are rejected with 422."""
    response = client.post("/api/auth/register", json=payload)
    assert response.status_code == 422


def test_password_is_securely_hashed(client: TestClient, db_session: Session) -> None:
    """Stored password must be a bcrypt hash and never plain text."""
    from app.services.security import verify_password

    plain_password = "MySecretPassword99!"
    response = _register_user(client, email="hash@example.com", password=plain_password)
    assert response.status_code == 201

    db_user = db_session.scalar(select(User).where(User.email == "hash@example.com"))
    assert db_user is not None
    assert db_user.hashed_password != plain_password
    assert db_user.hashed_password.startswith("$2")
    assert verify_password(plain_password, db_user.hashed_password) is True
    assert verify_password("WrongPassword", db_user.hashed_password) is False


def test_login_success_returns_jwt_with_claims(client: TestClient) -> None:
    """POST /api/auth/login returns a valid JWT containing user identity and role claims."""
    reg = _register_user(client, email="login@example.com", password="StrongPass123!")
    assert reg.status_code == 201
    user_id = reg.json()["id"]

    response = client.post(
        "/api/auth/login",
        json={"email": "login@example.com", "password": "StrongPass123!"},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert isinstance(body["access_token"], str) and len(body["access_token"]) > 20
    assert body["user"]["email"] == "login@example.com"
    assert body["user"]["role"] == UserRole.USER.value
    assert "hashed_password" not in body["user"]

    settings = get_settings()
    claims = jwt.decode(
        body["access_token"],
        settings.jwt_secret_key,
        algorithms=[settings.jwt_algorithm],
    )
    assert claims["sub"] == str(user_id)
    assert claims["role"] == UserRole.USER.value
    assert claims["email"] == "login@example.com"
    assert "exp" in claims


def test_login_rejects_incorrect_password(client: TestClient) -> None:
    """POST /api/auth/login returns 401 for an incorrect password."""
    _register_user(client, email="wrongpw@example.com", password="StrongPass123!")

    response = client.post(
        "/api/auth/login",
        json={"email": "wrongpw@example.com", "password": "WrongPassword!"},
    )
    assert response.status_code == 401


def test_login_rejects_unknown_email(client: TestClient) -> None:
    """POST /api/auth/login returns 401 for an unregistered email."""
    response = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "StrongPass123!"},
    )
    assert response.status_code == 401


def _build_dependency_test_client(db_session: Session) -> TestClient:
    """Create a minimal FastAPI test app mounted with auth dependencies."""
    from app.dependencies.auth import get_current_user, require_admin

    probe_app = FastAPI()

    @probe_app.get("/probe/me")
    def read_me(current_user: User = Depends(get_current_user)) -> dict[str, object]:
        return {"id": current_user.id, "email": current_user.email, "role": current_user.role}

    @probe_app.get("/probe/admin")
    def read_admin(admin_user: User = Depends(require_admin)) -> dict[str, object]:
        return {"id": admin_user.id, "role": admin_user.role}

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    probe_app.dependency_overrides[get_db] = _override_get_db
    return TestClient(probe_app)


def test_protected_route_rejects_missing_token(db_session: Session) -> None:
    """Requests without Authorization Bearer token fail with 401."""
    with _build_dependency_test_client(db_session) as probe_client:
        response = probe_client.get("/probe/me")
    assert response.status_code == 401


def test_protected_route_rejects_invalid_token(db_session: Session) -> None:
    """Requests with a tampered or malformed JWT fail with 401."""
    with _build_dependency_test_client(db_session) as probe_client:
        malformed = probe_client.get(
            "/probe/me",
            headers={"Authorization": "Bearer not.a.valid.jwt"},
        )
        wrong_secret = jwt.encode(
            {
                "sub": "1",
                "role": "user",
                "exp": datetime.now(timezone.utc) + timedelta(minutes=5),
            },
            "completely-wrong-secret-key-at-least-32-bytes",
            algorithm="HS256",
        )
        tampered = probe_client.get(
            "/probe/me",
            headers={"Authorization": f"Bearer {wrong_secret}"},
        )

    assert malformed.status_code == 401
    assert tampered.status_code == 401


def test_protected_route_rejects_expired_token(
    client: TestClient, db_session: Session
) -> None:
    """Requests with an expired JWT fail with 401."""
    from app.services.security import create_access_token

    reg = _register_user(client, email="expired@example.com")
    assert reg.status_code == 201
    user_id = reg.json()["id"]

    expired_token = create_access_token(
        user_id=user_id,
        email="expired@example.com",
        role=UserRole.USER.value,
        expires_delta=timedelta(seconds=-10),
    )

    with _build_dependency_test_client(db_session) as probe_client:
        response = probe_client.get(
            "/probe/me",
            headers={"Authorization": f"Bearer {expired_token}"},
        )

    assert response.status_code == 401


def test_normal_user_access_and_admin_forbidden(
    client: TestClient, db_session: Session
) -> None:
    """Normal user passes get_current_user (200) but is rejected by require_admin (403)."""
    _register_user(client, email="normal@example.com", password="StrongPass123!")
    login_res = client.post(
        "/api/auth/login",
        json={"email": "normal@example.com", "password": "StrongPass123!"},
    )
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    with _build_dependency_test_client(db_session) as probe_client:
        me_res = probe_client.get("/probe/me", headers=headers)
        admin_res = probe_client.get("/probe/admin", headers=headers)

    assert me_res.status_code == 200
    assert me_res.json()["email"] == "normal@example.com"
    assert me_res.json()["role"] == UserRole.USER.value
    assert admin_res.status_code == 403


def test_admin_authorization_allows_admin_user(
    client: TestClient, db_session: Session
) -> None:
    """User with role='admin' passes require_admin dependency (200)."""
    from app.services.security import hash_password

    admin_user = User(
        name="Admin User",
        email="admin@example.com",
        hashed_password=hash_password("AdminPass123!"),
        role=UserRole.ADMIN.value,
    )
    db_session.add(admin_user)
    db_session.flush()

    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin@example.com", "password": "AdminPass123!"},
    )
    assert login_res.status_code == 200
    token = login_res.json()["access_token"]

    with _build_dependency_test_client(db_session) as probe_client:
        admin_res = probe_client.get(
            "/probe/admin",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert admin_res.status_code == 200
    assert admin_res.json()["role"] == UserRole.ADMIN.value
