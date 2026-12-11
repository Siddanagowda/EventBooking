"""TDD tests for ticket booking, seat management, and PostgreSQL concurrency."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import threading

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.main import app
from app.models import Booking, BookingStatus, Event, User, UserRole
from app.services.security import create_access_token, hash_password


def _create_user_and_headers(
    db_session: Session,
    *,
    email: str,
    role: UserRole = UserRole.USER,
    name: str = "Booking User",
) -> tuple[User, dict[str, str]]:
    user = User(
        name=name,
        email=email,
        hashed_password=hash_password("StrongPass123!"),
        role=role.value,
    )
    db_session.add(user)
    db_session.commit()
    token = create_access_token(user_id=user.id, email=user.email, role=user.role)
    return user, {"Authorization": f"Bearer {token}"}


def _seed_event(
    db_session: Session,
    *,
    event_code: str = "BK-EVT-1",
    days_offset: int = 7,
    ticket_price: Decimal = Decimal("40.00"),
    total_seats: int = 50,
    available_seats: int = 50,
) -> Event:
    event = Event(
        event_code=event_code,
        name="Concert Night",
        venue="City Arena",
        category="Music",
        description="Live concert",
        event_datetime=datetime.now(timezone.utc) + timedelta(days=days_offset),
        ticket_price=ticket_price,
        total_seats=total_seats,
        available_seats=available_seats,
    )
    db_session.add(event)
    db_session.commit()
    return event


def test_book_one_ticket_success(client: TestClient, db_session: Session) -> None:
    """Authenticated user can book 1 ticket; available_seats decreases and status is confirmed."""
    user, headers = _create_user_and_headers(db_session, email="one@example.com")
    event = _seed_event(
        db_session,
        event_code="ONE-1",
        ticket_price=Decimal("35.50"),
        total_seats=20,
        available_seats=20,
    )

    response = client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 1},
        headers=headers,
    )

    assert response.status_code == 201
    data = response.json()
    assert data["user_id"] == user.id
    assert data["event_id"] == event.id
    assert data["tickets"] == 1
    assert Decimal(str(data["total_price"])) == Decimal("35.50")
    assert data["status"] == BookingStatus.CONFIRMED.value
    assert data["booked_at"] is not None

    db_session.refresh(event)
    assert event.available_seats == 19


def test_book_multiple_tickets_and_total_price_calculation(
    client: TestClient, db_session: Session
) -> None:
    """Booking multiple tickets calculates total_price and decrements available_seats."""
    _, headers = _create_user_and_headers(db_session, email="multi@example.com")
    event = _seed_event(
        db_session,
        event_code="MULTI-1",
        ticket_price=Decimal("42.25"),
        total_seats=30,
        available_seats=30,
    )

    response = client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 4},
        headers=headers,
    )

    assert response.status_code == 201
    data = response.json()
    assert data["tickets"] == 4
    assert Decimal(str(data["total_price"])) == Decimal("169.00")

    db_session.refresh(event)
    assert event.available_seats == 26


@pytest.mark.parametrize("bad_tickets", [0, -1, -5, 1.5, 2.0, "2", None, True])
def test_book_rejects_invalid_ticket_counts(
    client: TestClient, db_session: Session, bad_tickets: object
) -> None:
    """Zero, negative, decimal, boolean, or non-integer ticket counts return 422."""
    _, headers = _create_user_and_headers(db_session, email="badtix@example.com")
    event = _seed_event(db_session, event_code="BAD-TIX")

    response = client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": bad_tickets},
        headers=headers,
    )
    assert response.status_code == 422


def test_book_rejects_more_tickets_than_available(
    client: TestClient, db_session: Session
) -> None:
    """Requesting more tickets than available_seats fails with 409 without modifying seats."""
    _, headers = _create_user_and_headers(db_session, email="over@example.com")
    event = _seed_event(
        db_session,
        event_code="OVER-1",
        total_seats=10,
        available_seats=3,
    )

    response = client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 4},
        headers=headers,
    )
    assert response.status_code == 409

    db_session.refresh(event)
    assert event.available_seats == 3


def test_book_rejects_sold_out_event(client: TestClient, db_session: Session) -> None:
    """Booking a sold-out event returns 409 Conflict."""
    _, headers = _create_user_and_headers(db_session, email="soldout@example.com")
    event = _seed_event(
        db_session,
        event_code="SOLD-1",
        total_seats=10,
        available_seats=0,
    )

    response = client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 1},
        headers=headers,
    )
    assert response.status_code == 409


def test_book_rejects_past_event(client: TestClient, db_session: Session) -> None:
    """Booking a past event is rejected with 400 Bad Request."""
    _, headers = _create_user_and_headers(db_session, email="past@example.com")
    past_event = _seed_event(
        db_session,
        event_code="PAST-BK",
        days_offset=-2,
        total_seats=20,
        available_seats=20,
    )

    response = client.post(
        f"/api/events/{past_event.id}/book",
        json={"tickets": 1},
        headers=headers,
    )
    assert response.status_code == 400

    db_session.refresh(past_event)
    assert past_event.available_seats == 20


def test_book_rejects_invalid_event_id(client: TestClient, db_session: Session) -> None:
    """Booking a nonexistent event returns 404 Not Found."""
    _, headers = _create_user_and_headers(db_session, email="noevt@example.com")

    response = client.post(
        "/api/events/999999/book",
        json={"tickets": 1},
        headers=headers,
    )
    assert response.status_code == 404


def test_book_and_add_seats_require_authentication(client: TestClient) -> None:
    """Unauthenticated booking and add-seats requests fail with 401."""
    assert client.post("/api/events/1/book", json={"tickets": 1}).status_code == 401
    assert client.post("/api/events/1/add-seats", json={"seats": 10}).status_code == 401


def test_historical_booking_price_preserved_when_event_price_changes(
    client: TestClient, db_session: Session
) -> None:
    """Updating event ticket_price later must not change existing booking total_price."""
    _, user_headers = _create_user_and_headers(db_session, email="hist@example.com")
    _, admin_headers = _create_user_and_headers(
        db_session, email="admin_hist@example.com", role=UserRole.ADMIN
    )
    event = _seed_event(
        db_session,
        event_code="HIST-1",
        ticket_price=Decimal("50.00"),
        total_seats=20,
        available_seats=20,
    )

    book_res = client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 3},
        headers=user_headers,
    )
    assert book_res.status_code == 201
    booking_id = book_res.json()["id"]
    assert Decimal(str(book_res.json()["total_price"])) == Decimal("150.00")

    upd_res = client.put(
        f"/api/events/{event.id}",
        json={"ticket_price": "95.00"},
        headers=admin_headers,
    )
    assert upd_res.status_code == 200

    booking = db_session.get(Booking, booking_id)
    assert booking is not None
    assert booking.total_price == Decimal("150.00")


def test_admin_adds_seats_increases_total_and_available_preserving_bookings(
    client: TestClient, db_session: Session
) -> None:
    """Admin can add seats, increasing total_seats and available_seats while preserving bookings."""
    user, user_headers = _create_user_and_headers(db_session, email="seat_user@example.com")
    _, admin_headers = _create_user_and_headers(
        db_session, email="seat_admin@example.com", role=UserRole.ADMIN
    )
    event = _seed_event(
        db_session,
        event_code="SEATS-1",
        total_seats=10,
        available_seats=10,
    )

    book_res = client.post(
        f"/api/events/{event.id}/book",
        json={"tickets": 4},
        headers=user_headers,
    )
    assert book_res.status_code == 201
    booking_id = book_res.json()["id"]

    add_res = client.post(
        f"/api/events/{event.id}/add-seats",
        json={"seats": 25},
        headers=admin_headers,
    )
    assert add_res.status_code == 200
    data = add_res.json()
    assert data["total_seats"] == 35
    assert data["available_seats"] == 31

    preserved_booking = db_session.get(Booking, booking_id)
    assert preserved_booking is not None
    assert preserved_booking.user_id == user.id
    assert preserved_booking.tickets == 4


def test_normal_user_cannot_add_seats(client: TestClient, db_session: Session) -> None:
    """Normal user receives 403 Forbidden on POST /api/events/{id}/add-seats."""
    _, user_headers = _create_user_and_headers(db_session, email="no_add@example.com")
    event = _seed_event(db_session, event_code="NO-ADD")

    response = client.post(
        f"/api/events/{event.id}/add-seats",
        json={"seats": 10},
        headers=user_headers,
    )
    assert response.status_code == 403


@pytest.mark.parametrize("bad_seats", [0, -10, 5.5, 5.0, "10", None, False])
def test_add_seats_rejects_invalid_counts_and_missing_event(
    client: TestClient, db_session: Session, bad_seats: object
) -> None:
    """Invalid seat counts return 422 and missing event returns 404."""
    _, admin_headers = _create_user_and_headers(
        db_session, email="bad_seats_admin@example.com", role=UserRole.ADMIN
    )
    event = _seed_event(db_session, event_code="BAD-SEATS")

    bad_res = client.post(
        f"/api/events/{event.id}/add-seats",
        json={"seats": bad_seats},
        headers=admin_headers,
    )
    assert bad_res.status_code == 422

    missing_res = client.post(
        "/api/events/999999/add-seats",
        json={"seats": 10},
        headers=admin_headers,
    )
    assert missing_res.status_code == 404


def test_concurrent_booking_attempts_cannot_oversell() -> None:
    """Simultaneous bookings across separate PostgreSQL sessions must never oversell."""
    setup_db = SessionLocal()
    created_user_ids: list[int] = []
    event_id: int | None = None

    try:
        event = Event(
            event_code="CONC-EVT-5",
            name="Limited VIP Show",
            venue="Intimate Club",
            category="Music",
            description="Only 5 seats total",
            event_datetime=datetime.now(timezone.utc) + timedelta(days=14),
            ticket_price=Decimal("75.00"),
            total_seats=5,
            available_seats=5,
        )
        setup_db.add(event)

        tokens: list[str] = []
        for idx in range(8):
            user = User(
                name=f"Concurrent User {idx}",
                email=f"conc_user_{idx}@example.com",
                hashed_password=hash_password("StrongPass123!"),
                role=UserRole.USER.value,
            )
            setup_db.add(user)
            setup_db.flush()
            created_user_ids.append(user.id)
            tokens.append(
                create_access_token(user_id=user.id, email=user.email, role=user.role)
            )

        setup_db.commit()
        event_id = event.id
    finally:
        setup_db.close()

    barrier = threading.Barrier(8)

    def _attempt_booking(token: str) -> int:
        # Each worker uses its own TestClient and real SessionLocal PostgreSQL session.
        barrier.wait(timeout=10)
        with TestClient(app) as local_client:
            res = local_client.post(
                f"/api/events/{event_id}/book",
                json={"tickets": 2},
                headers={"Authorization": f"Bearer {token}"},
            )
        return res.status_code

    try:
        with ThreadPoolExecutor(max_workers=8) as executor:
            statuses = list(executor.map(_attempt_booking, tokens))

        # 5 seats available, 2 tickets per request -> exactly 2 succeed (4 tickets), 6 fail with 409.
        assert statuses.count(201) == 2
        assert statuses.count(409) == 6

        verify_db = SessionLocal()
        try:
            refreshed_event = verify_db.get(Event, event_id)
            assert refreshed_event is not None
            assert refreshed_event.available_seats == 1
            bookings = list(
                verify_db.scalars(
                    select(Booking).where(Booking.event_id == event_id)
                ).all()
            )
            assert len(bookings) == 2
            assert sum(b.tickets for b in bookings) == 4
        finally:
            verify_db.close()
    finally:
        cleanup_db = SessionLocal()
        try:
            if event_id is not None:
                cleanup_db.query(Booking).filter(Booking.event_id == event_id).delete()
                cleanup_db.query(Event).filter(Event.id == event_id).delete()
            if created_user_ids:
                cleanup_db.query(User).filter(User.id.in_(created_user_ids)).delete()
            cleanup_db.commit()
        finally:
            cleanup_db.close()
