"""Transactional ticket booking and seat capacity service logic."""

from datetime import timezone

from sqlalchemy import select
from sqlalchemy.orm import Session, joinedload

from app.models import Booking, BookingStatus, Event
from app.models.base import utc_now
from app.services.event_service import EventNotFoundError


class PastEventBookingError(Exception):
    """Raised when attempting to book tickets for a past event."""


class InsufficientSeatsError(Exception):
    """Raised when an event has no seats or fewer seats than requested."""


class BookingNotFoundError(Exception):
    """Raised when a requested booking does not exist."""


class BookingForbiddenError(Exception):
    """Raised when a user attempts to modify another user's booking."""


class BookingAlreadyCancelledError(Exception):
    """Raised when attempting to cancel an already cancelled booking."""


class CancellationNotAllowedError(Exception):
    """Raised when cancellation is attempted after the event has started."""


def book_tickets(
    db: Session,
    *,
    event_id: int,
    user_id: int,
    tickets: int,
) -> Booking:
    """Atomically book tickets using PostgreSQL row-level locking to prevent overselling."""
    try:
        # Serialize concurrent booking/seat mutations on this event row.
        event = db.scalar(
            select(Event).where(Event.id == event_id).with_for_update()
        )
        if event is None:
            raise EventNotFoundError(f"Event with id {event_id} not found.")

        event_dt = (
            event.event_datetime.replace(tzinfo=timezone.utc)
            if event.event_datetime.tzinfo is None
            else event.event_datetime.astimezone(timezone.utc)
        )
        if event_dt <= utc_now():
            raise PastEventBookingError("Cannot book tickets for a past event.")

        if event.available_seats == 0:
            raise InsufficientSeatsError("Event is sold out.")
        if tickets > event.available_seats:
            raise InsufficientSeatsError(
                f"Only {event.available_seats} seat(s) available."
            )

        event.available_seats -= tickets
        total_price = Booking.calculate_total_price(event.ticket_price, tickets)
        booking = Booking(
            user_id=user_id,
            event_id=event.id,
            tickets=tickets,
            total_price=total_price,
            status=BookingStatus.CONFIRMED.value,
        )
        db.add(booking)
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(booking)
    return booking


def add_event_seats(
    db: Session,
    *,
    event_id: int,
    seats: int,
) -> Event:
    """Atomically increase total_seats and available_seats while preserving bookings."""
    try:
        event = db.scalar(
            select(Event).where(Event.id == event_id).with_for_update()
        )
        if event is None:
            raise EventNotFoundError(f"Event with id {event_id} not found.")

        event.total_seats += seats
        event.available_seats += seats
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(event)
    return event


def list_user_bookings(db: Session, *, user_id: int) -> list[Booking]:
    """Return all bookings belonging to the specified user, newest first."""
    stmt = (
        select(Booking)
        .options(joinedload(Booking.event))
        .where(Booking.user_id == user_id)
        .order_by(Booking.booked_at.desc(), Booking.id.desc())
    )
    return list(db.scalars(stmt).all())


def cancel_booking(
    db: Session,
    *,
    booking_id: int,
    user_id: int,
) -> Booking:
    """Atomically cancel a booking and return tickets to available_seats."""
    try:
        # Lock the booking row first so concurrent cancellations serialize cleanly.
        booking = db.scalar(
            select(Booking).where(Booking.id == booking_id).with_for_update()
        )
        if booking is None:
            raise BookingNotFoundError(f"Booking with id {booking_id} not found.")
        if booking.user_id != user_id:
            raise BookingForbiddenError(
                "You do not have permission to cancel this booking."
            )
        if booking.status == BookingStatus.CANCELLED.value:
            raise BookingAlreadyCancelledError("Booking is already cancelled.")

        event = db.scalar(
            select(Event).where(Event.id == booking.event_id).with_for_update()
        )
        if event is None:
            raise EventNotFoundError(f"Event with id {booking.event_id} not found.")

        event_dt = (
            event.event_datetime.replace(tzinfo=timezone.utc)
            if event.event_datetime.tzinfo is None
            else event.event_datetime.astimezone(timezone.utc)
        )
        if event_dt <= utc_now():
            raise CancellationNotAllowedError(
                "Cannot cancel a booking after the event has started."
            )

        booking.status = BookingStatus.CANCELLED.value
        event.available_seats += booking.tickets
        db.commit()
    except Exception:
        db.rollback()
        raise

    refreshed = db.scalar(
        select(Booking)
        .options(joinedload(Booking.event))
        .where(Booking.id == booking_id)
    )
    assert refreshed is not None
    return refreshed
