"""TDD tests for booking history retrieval and booking cancellation."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from decimal import Decimal
import threading

from fastapi.testclient import TestClient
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
    name: str = "History User",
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
    event_code: str = "HIST-EVT",
    name: str = "Symphony Night",
    days_offset: int = 7,
    ticket_price: Decimal = Decimal("60.00"),
    total_seats: int = 40,
    available_seats: int = 40,
) -> Event:
    event = Event(
        event_code=event_code,
        name=name,
        venue="Grand Theater",
        category="Music",
        description="Orchestra concert",
        event_datetime=datetime.now(timezone.utc) + timedelta(days=days_offset),
        ticket_price=ticket_price,
        total_seats=total_seats,
        available_seats=available_seats,
    )
    db_session.add(event)
    db_session.commit()
    return event


def _seed_booking(
    db_session: Session,
    *,
    user: User,
    event: Event,
    tickets: int = 2,
    status: BookingStatus = BookingStatus.CONFIRMED,
) -> Booking:
    booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=tickets,
        total_price=Booking.calculate_total_price(event.ticket_price, tickets),
        status=status.value,
    )
    db_session.add(booking)
    db_session.commit()
    return booking


def test_user_views_own_bookings_with_event_details(
    client: TestClient, db_session: Session
) -> None:
    """GET /api/bookings/me returns user's bookings with event details, price, date, and status."""
    user, headers = _create_user_and_headers(db_session, email="me@example.com")
    event = _seed_event(
        db_session,
        event_code="ME-1",
        name="Jazz Festival",
        ticket_price=Decimal("45.00"),
        total_seats=50,
        available_seats=47,
    )
    booking = _seed_booking(db_session, user=user, event=event, tickets=3)

    response = client.get("/api/bookings/me", headers=headers)

    assert response.status_code == 200
    items = response.json()
    assert len(items) == 1
    item = items[0]
    assert item["id"] == booking.id
    assert item["tickets"] == 3
    assert Decimal(str(item["total_price"])) == Decimal("135.00")
    assert item["booked_at"] is not None
    assert item["status"] == BookingStatus.CONFIRMED.value
    assert item["event"]["id"] == event.id
    assert item["event"]["event_code"] == "ME-1"
    assert item["event"]["name"] == "Jazz Festival"
    assert item["event"]["venue"] == "Grand Theater"


def test_user_cannot_see_another_users_bookings(
    client: TestClient, db_session: Session
) -> None:
    """GET /api/bookings/me must never expose another user's bookings."""
    user_a, headers_a = _create_user_and_headers(db_session, email="user_a@example.com")
    user_b, _ = _create_user_and_headers(db_session, email="user_b@example.com")
    event = _seed_event(db_session, event_code="PRIV-1")
    booking_a = _seed_booking(db_session, user=user_a, event=event, tickets=1)
    _seed_booking(db_session, user=user_b, event=event, tickets=4)

    response = client.get("/api/bookings/me", headers=headers_a)

    assert response.status_code == 200
    items = response.json()
    assert [item["id"] for item in items] == [booking_a.id]


def test_successful_cancellation_restores_seats_and_updates_status(
    client: TestClient, db_session: Session
) -> None:
    """Cancelling a confirmed booking marks it cancelled, restores seats, and keeps the record."""
    user, headers = _create_user_and_headers(db_session, email="cancel_ok@example.com")
    event = _seed_event(
        db_session,
        event_code="CAN-OK",
        total_seats=20,
        available_seats=15,
    )
    booking = _seed_booking(db_session, user=user, event=event, tickets=5)

    response = client.post(f"/api/bookings/{booking.id}/cancel", headers=headers)

    assert response.status_code == 200
    data = response.json()
    assert data["id"] == booking.id
    assert data["status"] == BookingStatus.CANCELLED.value
    assert data["event"]["available_seats"] == 20

    db_session.refresh(booking)
    db_session.refresh(event)
    assert booking.status == BookingStatus.CANCELLED.value
    assert event.available_seats == 20


def test_user_cannot_cancel_another_users_booking(
    client: TestClient, db_session: Session
) -> None:
    """Attempting to cancel someone else's booking returns 403 and leaves state unchanged."""
    owner, _ = _create_user_and_headers(db_session, email="owner@example.com")
    _, intruder_headers = _create_user_and_headers(db_session, email="intruder@example.com")
    event = _seed_event(
        db_session,
        event_code="CAN-FORBID",
        total_seats=20,
        available_seats=17,
    )
    booking = _seed_booking(db_session, user=owner, event=event, tickets=3)

    response = client.post(
        f"/api/bookings/{booking.id}/cancel",
        headers=intruder_headers,
    )

    assert response.status_code == 403
    db_session.refresh(booking)
    db_session.refresh(event)
    assert booking.status == BookingStatus.CONFIRMED.value
    assert event.available_seats == 17


def test_cannot_cancel_after_event_start(client: TestClient, db_session: Session) -> None:
    """Cancellation after event_datetime has passed returns 400 Bad Request."""
    user, headers = _create_user_and_headers(db_session, email="late@example.com")
    past_event = _seed_event(
        db_session,
        event_code="CAN-PAST",
        days_offset=-1,
        total_seats=20,
        available_seats=18,
    )
    booking = _seed_booking(db_session, user=user, event=past_event, tickets=2)

    response = client.post(f"/api/bookings/{booking.id}/cancel", headers=headers)

    assert response.status_code == 400
    db_session.refresh(booking)
    db_session.refresh(past_event)
    assert booking.status == BookingStatus.CONFIRMED.value
    assert past_event.available_seats == 18


def test_double_cancellation_rejected(client: TestClient, db_session: Session) -> None:
    """Cancelling an already cancelled booking fails with 409 and does not double-restore seats."""
    user, headers = _create_user_and_headers(db_session, email="double@example.com")
    event = _seed_event(
        db_session,
        event_code="CAN-DUP",
        total_seats=20,
        available_seats=16,
    )
    booking = _seed_booking(db_session, user=user, event=event, tickets=4)

    first = client.post(f"/api/bookings/{booking.id}/cancel", headers=headers)
    assert first.status_code == 200

    second = client.post(f"/api/bookings/{booking.id}/cancel", headers=headers)
    assert second.status_code == 409

    db_session.refresh(event)
    assert event.available_seats == 20


def test_cancel_invalid_booking_id_returns_404(
    client: TestClient, db_session: Session
) -> None:
    """Cancelling a nonexistent booking returns 404 Not Found."""
    _, headers = _create_user_and_headers(db_session, email="missing_bk@example.com")

    response = client.post("/api/bookings/999999/cancel", headers=headers)
    assert response.status_code == 404


def test_bookings_endpoints_require_authentication(client: TestClient) -> None:
    """Unauthenticated access to booking history and cancel endpoints returns 401."""
    assert client.get("/api/bookings/me").status_code == 401
    assert client.post("/api/bookings/1/cancel").status_code == 401


def test_concurrent_cancellation_attempts_restore_seats_once() -> None:
    """Simultaneous cancellation requests for the same booking only cancel and restore seats once."""
    setup_db = SessionLocal()
    user_id: int | None = None
    event_id: int | None = None
    booking_id: int | None = None
    token = ""

    try:
        user = User(
            name="Concurrent Canceller",
            email="conc_cancel@example.com",
            hashed_password=hash_password("StrongPass123!"),
            role=UserRole.USER.value,
        )
        event = Event(
            event_code="CONC-CAN-1",
            name="Concurrent Cancel Show",
            venue="Main Hall",
            category="Theater",
            event_datetime=datetime.now(timezone.utc) + timedelta(days=10),
            ticket_price=Decimal("50.00"),
            total_seats=20,
            available_seats=15,
        )
        setup_db.add_all([user, event])
        setup_db.flush()

        booking = Booking(
            user_id=user.id,
            event_id=event.id,
            tickets=5,
            total_price=Decimal("250.00"),
            status=BookingStatus.CONFIRMED.value,
        )
        setup_db.add(booking)
        setup_db.commit()

        user_id = user.id
        event_id = event.id
        booking_id = booking.id
        token = create_access_token(user_id=user.id, email=user.email, role=user.role)
    finally:
        setup_db.close()

    barrier = threading.Barrier(6)

    def _attempt_cancel(_: int) -> int:
        barrier.wait(timeout=10)
        with TestClient(app) as local_client:
            res = local_client.post(
                f"/api/bookings/{booking_id}/cancel",
                headers={"Authorization": f"Bearer {token}"},
            )
        return res.status_code

    try:
        with ThreadPoolExecutor(max_workers=6) as executor:
            statuses = list(executor.map(_attempt_cancel, range(6)))

        assert statuses.count(200) == 1
        assert statuses.count(409) == 5

        verify_db = SessionLocal()
        try:
            refreshed_event = verify_db.get(Event, event_id)
            refreshed_booking = verify_db.get(Booking, booking_id)
            assert refreshed_event is not None
            assert refreshed_booking is not None
            assert refreshed_booking.status == BookingStatus.CANCELLED.value
            assert refreshed_event.available_seats == 20
        finally:
            verify_db.close()
    finally:
        cleanup_db = SessionLocal()
        try:
            if booking_id is not None:
                cleanup_db.query(Booking).filter(Booking.id == booking_id).delete()
            if event_id is not None:
                cleanup_db.query(Event).filter(Event.id == event_id).delete()
            if user_id is not None:
                cleanup_db.query(User).filter(User.id == user_id).delete()
            cleanup_db.commit()
        finally:
            cleanup_db.close()
