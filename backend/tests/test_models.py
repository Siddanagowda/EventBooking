"""TDD tests for User, Event, and Booking SQLAlchemy models and DB constraints."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.database import engine


def _future_dt(days: int = 7) -> datetime:
    return datetime.now(timezone.utc) + timedelta(days=days)


def test_required_tables_and_columns_exist_in_postgres() -> None:
    """Migrated schema should contain users, events, and bookings tables with expected columns."""
    inspector = inspect(engine)
    tables = set(inspector.get_table_names())
    assert {"users", "events", "bookings"}.issubset(tables)

    user_cols = {col["name"] for col in inspector.get_columns("users")}
    assert {
        "id",
        "name",
        "email",
        "hashed_password",
        "role",
        "created_at",
        "updated_at",
    }.issubset(user_cols)

    event_cols = {col["name"] for col in inspector.get_columns("events")}
    assert {
        "id",
        "event_code",
        "name",
        "venue",
        "category",
        "description",
        "event_datetime",
        "ticket_price",
        "total_seats",
        "available_seats",
        "created_at",
        "updated_at",
    }.issubset(event_cols)

    booking_cols = {col["name"] for col in inspector.get_columns("bookings")}
    assert {
        "id",
        "user_id",
        "event_id",
        "tickets",
        "total_price",
        "booked_at",
        "status",
    }.issubset(booking_cols)


def test_user_email_must_be_unique(db_session: Session) -> None:
    """Duplicate user emails must raise IntegrityError."""
    from app.models import User, UserRole

    u1 = User(
        name="Alice",
        email="alice@example.com",
        hashed_password="hashed_pw_1",
        role=UserRole.USER,
    )
    db_session.add(u1)
    db_session.flush()

    u2 = User(
        name="Alice Duplicate",
        email="alice@example.com",
        hashed_password="hashed_pw_2",
        role=UserRole.USER,
    )
    db_session.add(u2)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


def test_user_role_must_be_valid(db_session: Session) -> None:
    """User role check constraint rejects unsupported roles."""
    from app.models import User

    invalid_user = User(
        name="Bob",
        email="bob@example.com",
        hashed_password="hashed_pw",
        role="superadmin",
    )
    db_session.add(invalid_user)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


def test_event_code_must_be_unique(db_session: Session) -> None:
    """Duplicate event_code values must raise IntegrityError."""
    from app.models import Event

    e1 = Event(
        event_code="EVT-001",
        name="Tech Conf",
        venue="Hall A",
        category="Technology",
        description="Annual conference",
        event_datetime=_future_dt(),
        ticket_price=Decimal("49.99"),
        total_seats=100,
        available_seats=100,
    )
    db_session.add(e1)
    db_session.flush()

    e2 = Event(
        event_code="EVT-001",
        name="Tech Conf 2",
        venue="Hall B",
        category="Technology",
        event_datetime=_future_dt(10),
        ticket_price=Decimal("59.99"),
        total_seats=50,
        available_seats=50,
    )
    db_session.add(e2)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


@pytest.mark.parametrize(
    ("ticket_price", "total_seats", "available_seats"),
    [
        (Decimal("-1.00"), 10, 10),   # negative ticket_price
        (Decimal("10.00"), -5, 0),    # negative total_seats
        (Decimal("10.00"), 10, -1),   # negative available_seats
        (Decimal("10.00"), 10, 11),   # available_seats > total_seats
    ],
)
def test_event_rejects_invalid_price_and_seat_values(
    db_session: Session,
    ticket_price: Decimal,
    total_seats: int,
    available_seats: int,
) -> None:
    """Event check constraints reject negative prices, negative seats, and available > total."""
    from app.models import Event

    bad_event = Event(
        event_code="EVT-BAD",
        name="Invalid Event",
        venue="Nowhere",
        category="Other",
        event_datetime=_future_dt(),
        ticket_price=ticket_price,
        total_seats=total_seats,
        available_seats=available_seats,
    )
    db_session.add(bad_event)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


def test_booking_requires_existing_user_and_event(db_session: Session) -> None:
    """Booking foreign keys reject nonexistent user_id or event_id."""
    from app.models import Booking, BookingStatus

    orphan_booking = Booking(
        user_id=999999,
        event_id=999999,
        tickets=2,
        total_price=Decimal("100.00"),
        status=BookingStatus.CONFIRMED,
    )
    db_session.add(orphan_booking)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


@pytest.mark.parametrize("invalid_tickets", [0, -2])
def test_booking_tickets_must_be_positive(db_session: Session, invalid_tickets: int) -> None:
    """Booking check constraint rejects zero or negative ticket counts."""
    from app.models import Booking, BookingStatus, Event, User, UserRole

    user = User(
        name="Carol",
        email="carol@example.com",
        hashed_password="hashed_pw",
        role=UserRole.USER,
    )
    event = Event(
        event_code="EVT-100",
        name="Music Night",
        venue="Arena",
        category="Music",
        event_datetime=_future_dt(),
        ticket_price=Decimal("25.00"),
        total_seats=50,
        available_seats=50,
    )
    db_session.add_all([user, event])
    db_session.flush()

    bad_booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=invalid_tickets,
        total_price=Decimal("0.00"),
        status=BookingStatus.CONFIRMED,
    )
    db_session.add(bad_booking)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


def test_booking_status_must_be_valid(db_session: Session) -> None:
    """Booking status check constraint rejects unsupported statuses."""
    from app.models import Booking, Event, User, UserRole

    user = User(
        name="Dave",
        email="dave@example.com",
        hashed_password="hashed_pw",
        role=UserRole.USER,
    )
    event = Event(
        event_code="EVT-200",
        name="Comedy Show",
        venue="Club",
        category="Comedy",
        event_datetime=_future_dt(),
        ticket_price=Decimal("30.00"),
        total_seats=40,
        available_seats=40,
    )
    db_session.add_all([user, event])
    db_session.flush()

    bad_booking = Booking(
        user_id=user.id,
        event_id=event.id,
        tickets=1,
        total_price=Decimal("30.00"),
        status="pending",
    )
    db_session.add(bad_booking)
    with pytest.raises(IntegrityError):
        db_session.flush()
    db_session.rollback()


def test_relationships_and_total_price_snapshot(db_session: Session) -> None:
    """Relationships link User, Event, and Booking, and total_price preserves price snapshot."""
    from app.models import Booking, BookingStatus, Event, User, UserRole

    user = User(
        name="Eve",
        email="eve@example.com",
        hashed_password="hashed_pw",
        role=UserRole.ADMIN,
    )
    event = Event(
        event_code="EVT-300",
        name="Jazz Evening",
        venue="Blue Hall",
        category="Music",
        description=None,
        event_datetime=_future_dt(),
        ticket_price=Decimal("45.50"),
        total_seats=100,
        available_seats=100,
    )
    db_session.add_all([user, event])
    db_session.flush()

    booking = Booking(
        user=user,
        event=event,
        tickets=3,
        total_price=Booking.calculate_total_price(event.ticket_price, 3),
        status=BookingStatus.CONFIRMED,
    )
    db_session.add(booking)
    db_session.flush()

    # Price snapshot check: updating event price later must not alter existing booking total_price
    event.ticket_price = Decimal("80.00")
    db_session.flush()
    db_session.refresh(user)
    db_session.refresh(event)
    db_session.refresh(booking)

    assert booking.total_price == Decimal("136.50")
    assert booking.user.id == user.id
    assert booking.event.id == event.id
    assert [b.id for b in user.bookings] == [booking.id]
    assert [b.id for b in event.bookings] == [booking.id]
    assert booking.booked_at is not None
    assert user.created_at is not None
    assert user.updated_at is not None
    assert event.created_at is not None
    assert event.updated_at is not None
