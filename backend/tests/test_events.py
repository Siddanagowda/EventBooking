"""TDD tests for event management REST APIs."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Booking, BookingStatus, Event, User, UserRole
from app.services.security import create_access_token, hash_password


def _future_iso(days: int = 7, hours: int = 0) -> str:
    dt = datetime.now(timezone.utc) + timedelta(days=days, hours=hours)
    return dt.isoformat()


def _create_user_and_headers(
    db_session: Session,
    *,
    email: str,
    role: UserRole = UserRole.USER,
    name: str = "Test User",
) -> tuple[User, dict[str, str]]:
    user = User(
        name=name,
        email=email,
        hashed_password=hash_password("StrongPass123!"),
        role=role.value,
    )
    db_session.add(user)
    db_session.flush()
    token = create_access_token(user_id=user.id, email=user.email, role=user.role)
    return user, {"Authorization": f"Bearer {token}"}


def _seed_event(
    db_session: Session,
    *,
    event_code: str = "EVT-100",
    name: str = "Sample Event",
    venue: str = "Main Hall",
    category: str = "Music",
    description: str | None = "Sample description",
    days_offset: int = 5,
    ticket_price: Decimal = Decimal("50.00"),
    total_seats: int = 100,
    available_seats: int = 100,
) -> Event:
    event = Event(
        event_code=event_code,
        name=name,
        venue=venue,
        category=category,
        description=description,
        event_datetime=datetime.now(timezone.utc) + timedelta(days=days_offset),
        ticket_price=ticket_price,
        total_seats=total_seats,
        available_seats=available_seats,
    )
    db_session.add(event)
    db_session.flush()
    return event


def test_admin_creates_event_success(client: TestClient, db_session: Session) -> None:
    """Admin can create an event and available_seats defaults to total_seats when omitted."""
    _, admin_headers = _create_user_and_headers(
        db_session, email="admin_evt@example.com", role=UserRole.ADMIN
    )

    payload = {
        "event_code": "CONF-2027",
        "name": "Python Summit",
        "venue": "Convention Center",
        "category": "Technology",
        "description": "Annual Python conference",
        "event_datetime": _future_iso(30),
        "ticket_price": "120.50",
        "total_seats": 250,
    }
    response = client.post("/api/events", json=payload, headers=admin_headers)

    assert response.status_code == 201
    data = response.json()
    assert data["event_code"] == "CONF-2027"
    assert data["name"] == "Python Summit"
    assert data["venue"] == "Convention Center"
    assert data["category"] == "Technology"
    assert data["description"] == "Annual Python conference"
    assert Decimal(str(data["ticket_price"])) == Decimal("120.50")
    assert data["total_seats"] == 250
    assert data["available_seats"] == 250


def test_normal_user_cannot_create_event(client: TestClient, db_session: Session) -> None:
    """Normal user receives 403 Forbidden when attempting to create an event."""
    _, user_headers = _create_user_and_headers(
        db_session, email="normal_evt@example.com", role=UserRole.USER
    )

    payload = {
        "event_code": "USER-EVT",
        "name": "Unauthorized Event",
        "venue": "Room 1",
        "category": "Music",
        "event_datetime": _future_iso(10),
        "ticket_price": "25.00",
        "total_seats": 50,
    }
    response = client.post("/api/events", json=payload, headers=user_headers)
    assert response.status_code == 403


def test_unauthenticated_user_cannot_access_events(client: TestClient) -> None:
    """Unauthenticated requests to event endpoints are rejected with 401."""
    assert client.get("/api/events").status_code == 401
    assert client.get("/api/events/search").status_code == 401
    assert client.post("/api/events", json={}).status_code == 401


def test_create_event_rejects_duplicate_event_code(
    client: TestClient, db_session: Session
) -> None:
    """Duplicate event_code returns HTTP 409 Conflict."""
    _, admin_headers = _create_user_and_headers(
        db_session, email="admin_dup@example.com", role=UserRole.ADMIN
    )
    _seed_event(db_session, event_code="DUP-CODE")

    payload = {
        "event_code": "DUP-CODE",
        "name": "Another Event",
        "venue": "Venue B",
        "category": "Art",
        "event_datetime": _future_iso(12),
        "ticket_price": "40.00",
        "total_seats": 80,
    }
    response = client.post("/api/events", json=payload, headers=admin_headers)
    assert response.status_code == 409
    assert "event_code" in response.json()["detail"].lower() or "code" in response.json()["detail"].lower()


@pytest.mark.parametrize(
    "overrides",
    [
        {"event_code": "   "},
        {"name": ""},
        {"venue": ""},
        {"category": ""},
        {"event_datetime": "not-a-date"},
        {"event_datetime": (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()},
        {"ticket_price": "-5.00"},
        {"total_seats": 0},
        {"total_seats": -10},
        {"total_seats": 20, "available_seats": -1},
        {"total_seats": 20, "available_seats": 25},
    ],
)
def test_create_event_rejects_invalid_data(
    client: TestClient, db_session: Session, overrides: dict[str, object]
) -> None:
    """Invalid event payloads are rejected with HTTP 422."""
    _, admin_headers = _create_user_and_headers(
        db_session, email="admin_bad@example.com", role=UserRole.ADMIN
    )
    payload: dict[str, object] = {
        "event_code": "VALID-1",
        "name": "Valid Event",
        "venue": "Valid Venue",
        "category": "Music",
        "event_datetime": _future_iso(10),
        "ticket_price": "30.00",
        "total_seats": 100,
    }
    payload.update(overrides)
    response = client.post("/api/events", json=payload, headers=admin_headers)
    assert response.status_code == 422


def test_list_upcoming_events_excludes_past_events(
    client: TestClient, db_session: Session
) -> None:
    """GET /api/events returns upcoming events ordered chronologically and excludes past events."""
    _, user_headers = _create_user_and_headers(
        db_session, email="viewer@example.com", role=UserRole.USER
    )
    _seed_event(db_session, event_code="PAST-1", name="Old Concert", days_offset=-2)
    _seed_event(db_session, event_code="FUT-2", name="Later Event", days_offset=10)
    _seed_event(db_session, event_code="FUT-1", name="Sooner Event", days_offset=3)

    response = client.get("/api/events", headers=user_headers)
    assert response.status_code == 200
    events = response.json()
    codes = [item["event_code"] for item in events]
    assert "PAST-1" not in codes
    assert codes == ["FUT-1", "FUT-2"]


def test_search_events_by_name_venue_category_date_and_price(
    client: TestClient, db_session: Session
) -> None:
    """GET /api/events/search supports filtering by name, venue, category, date range, and price range."""
    _, user_headers = _create_user_and_headers(
        db_session, email="searcher@example.com", role=UserRole.USER
    )
    _seed_event(
        db_session,
        event_code="SRC-1",
        name="Indie Rock Night",
        venue="Starlight Arena",
        category="Music",
        days_offset=5,
        ticket_price=Decimal("40.00"),
    )
    _seed_event(
        db_session,
        event_code="SRC-2",
        name="AI Engineering Summit",
        venue="Metro Tech Hub",
        category="Technology",
        days_offset=15,
        ticket_price=Decimal("150.00"),
    )
    _seed_event(
        db_session,
        event_code="SRC-3",
        name="Acoustic Jazz Gala",
        venue="Starlight Lounge",
        category="Music",
        days_offset=25,
        ticket_price=Decimal("85.00"),
    )
    _seed_event(
        db_session,
        event_code="SRC-PAST",
        name="Indie Rock Past",
        venue="Starlight Arena",
        category="Music",
        days_offset=-3,
        ticket_price=Decimal("40.00"),
    )

    by_name = client.get("/api/events/search", params={"name": "rock"}, headers=user_headers)
    assert by_name.status_code == 200
    assert [e["event_code"] for e in by_name.json()] == ["SRC-1"]

    by_venue = client.get("/api/events/search", params={"venue": "starlight"}, headers=user_headers)
    assert by_venue.status_code == 200
    assert [e["event_code"] for e in by_venue.json()] == ["SRC-1", "SRC-3"]

    by_category = client.get(
        "/api/events/search", params={"category": "Technology"}, headers=user_headers
    )
    assert by_category.status_code == 200
    assert [e["event_code"] for e in by_category.json()] == ["SRC-2"]

    start = (datetime.now(timezone.utc) + timedelta(days=10)).isoformat()
    end = (datetime.now(timezone.utc) + timedelta(days=20)).isoformat()
    by_date = client.get(
        "/api/events/search",
        params={"start_date": start, "end_date": end},
        headers=user_headers,
    )
    assert by_date.status_code == 200
    assert [e["event_code"] for e in by_date.json()] == ["SRC-2"]

    by_price = client.get(
        "/api/events/search",
        params={"min_price": "50", "max_price": "100"},
        headers=user_headers,
    )
    assert by_price.status_code == 200
    assert [e["event_code"] for e in by_price.json()] == ["SRC-3"]


def test_search_rejects_invalid_ranges(client: TestClient, db_session: Session) -> None:
    """Search validates min_price <= max_price and start_date <= end_date."""
    _, user_headers = _create_user_and_headers(
        db_session, email="badsearch@example.com", role=UserRole.USER
    )
    bad_price = client.get(
        "/api/events/search",
        params={"min_price": "100", "max_price": "50"},
        headers=user_headers,
    )
    assert bad_price.status_code == 422

    start = _future_iso(20)
    end = _future_iso(10)
    bad_date = client.get(
        "/api/events/search",
        params={"start_date": start, "end_date": end},
        headers=user_headers,
    )
    assert bad_date.status_code == 422


def test_admin_updates_event_without_overwriting_unrelated_fields(
    client: TestClient, db_session: Session
) -> None:
    """PUT /api/events/{id} updates only specified fields and preserves unrelated fields."""
    _, admin_headers = _create_user_and_headers(
        db_session, email="admin_upd@example.com", role=UserRole.ADMIN
    )
    event = _seed_event(
        db_session,
        event_code="UPD-1",
        name="Original Name",
        venue="Original Venue",
        category="Music",
        description="Keep this description",
        ticket_price=Decimal("75.00"),
        total_seats=100,
        available_seats=60,
    )

    response = client.put(
        f"/api/events/{event.id}",
        json={"venue": "Updated Grand Hall", "ticket_price": "90.00"},
        headers=admin_headers,
    )

    assert response.status_code == 200
    data = response.json()
    assert data["venue"] == "Updated Grand Hall"
    assert Decimal(str(data["ticket_price"])) == Decimal("90.00")
    assert data["event_code"] == "UPD-1"
    assert data["name"] == "Original Name"
    assert data["category"] == "Music"
    assert data["description"] == "Keep this description"
    assert data["total_seats"] == 100
    assert data["available_seats"] == 60


def test_admin_update_rejects_duplicate_code_invalid_seats_and_missing_id(
    client: TestClient, db_session: Session
) -> None:
    """PUT /api/events/{id} enforces uniqueness, seat bounds, and 404 for unknown ID."""
    _, admin_headers = _create_user_and_headers(
        db_session, email="admin_upd_err@example.com", role=UserRole.ADMIN
    )
    e1 = _seed_event(db_session, event_code="CODE-1", total_seats=50, available_seats=40)
    _seed_event(db_session, event_code="CODE-2", total_seats=50, available_seats=50)

    dup = client.put(
        f"/api/events/{e1.id}",
        json={"event_code": "CODE-2"},
        headers=admin_headers,
    )
    assert dup.status_code == 409

    bad_seats = client.put(
        f"/api/events/{e1.id}",
        json={"total_seats": 30},
        headers=admin_headers,
    )
    assert bad_seats.status_code == 422

    missing = client.put(
        "/api/events/999999",
        json={"name": "Ghost"},
        headers=admin_headers,
    )
    assert missing.status_code == 404


def test_admin_deletes_unbooked_event_and_blocks_deleting_booked_event(
    client: TestClient, db_session: Session
) -> None:
    """Admin can delete an unbooked event, while deleting an event with bookings is blocked (409)."""
    user, _ = _create_user_and_headers(
        db_session, email="booker@example.com", role=UserRole.USER
    )
    _, admin_headers = _create_user_and_headers(
        db_session, email="admin_del@example.com", role=UserRole.ADMIN
    )
    free_event = _seed_event(db_session, event_code="DEL-FREE")
    booked_event = _seed_event(db_session, event_code="DEL-BOOKED")

    booking = Booking(
        user_id=user.id,
        event_id=booked_event.id,
        tickets=2,
        total_price=Booking.calculate_total_price(booked_event.ticket_price, 2),
        status=BookingStatus.CONFIRMED.value,
    )
    db_session.add(booking)
    db_session.flush()

    del_ok = client.delete(f"/api/events/{free_event.id}", headers=admin_headers)
    assert del_ok.status_code == 204
    assert db_session.scalar(select(Event).where(Event.id == free_event.id)) is None

    del_blocked = client.delete(f"/api/events/{booked_event.id}", headers=admin_headers)
    assert del_blocked.status_code == 409
    assert db_session.scalar(select(Event).where(Event.id == booked_event.id)) is not None

    del_missing = client.delete("/api/events/999999", headers=admin_headers)
    assert del_missing.status_code == 404


def test_normal_user_cannot_update_or_delete_event(
    client: TestClient, db_session: Session
) -> None:
    """Normal users receive 403 Forbidden on PUT and DELETE event endpoints."""
    _, user_headers = _create_user_and_headers(
        db_session, email="normal_mut@example.com", role=UserRole.USER
    )
    event = _seed_event(db_session, event_code="LOCKED-1")

    upd = client.put(
        f"/api/events/{event.id}",
        json={"name": "Hacked"},
        headers=user_headers,
    )
    dele = client.delete(f"/api/events/{event.id}", headers=user_headers)

    assert upd.status_code == 403
    assert dele.status_code == 403
