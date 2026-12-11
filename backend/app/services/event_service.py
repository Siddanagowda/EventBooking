"""Event management business logic."""

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Booking, Event
from app.models.base import utc_now
from app.schemas.event import EventCreateRequest, EventSearchFilters, EventUpdateRequest


class DuplicateEventCodeError(Exception):
    """Raised when an event_code already exists."""


class EventNotFoundError(Exception):
    """Raised when a requested event does not exist."""


class EventValidationError(Exception):
    """Raised when an event update violates domain invariants."""


class EventHasBookingsError(Exception):
    """Raised when attempting to delete an event that has existing bookings."""


def create_event(db: Session, payload: EventCreateRequest) -> Event:
    """Create a new event after verifying event_code uniqueness."""
    existing = db.scalar(select(Event).where(Event.event_code == payload.event_code))
    if existing is not None:
        raise DuplicateEventCodeError(f"Event code '{payload.event_code}' already exists.")

    available_seats = (
        payload.available_seats if payload.available_seats is not None else payload.total_seats
    )
    event = Event(
        event_code=payload.event_code,
        name=payload.name,
        venue=payload.venue,
        category=payload.category,
        description=payload.description,
        event_datetime=payload.event_datetime,
        ticket_price=payload.ticket_price,
        total_seats=payload.total_seats,
        available_seats=available_seats,
    )
    db.add(event)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateEventCodeError(f"Event code '{payload.event_code}' already exists.") from exc
    db.refresh(event)
    return event


def list_upcoming_events(db: Session) -> list[Event]:
    """Return all upcoming events ordered chronologically."""
    now = utc_now()
    stmt = (
        select(Event)
        .where(Event.event_datetime >= now)
        .order_by(Event.event_datetime.asc(), Event.id.asc())
    )
    return list(db.scalars(stmt).all())


def search_events(db: Session, filters: EventSearchFilters) -> list[Event]:
    """Search upcoming events matching optional name, venue, category, date, and price filters."""
    now = utc_now()
    stmt = select(Event).where(Event.event_datetime >= now)

    if filters.name:
        stmt = stmt.where(Event.name.ilike(f"%{filters.name.strip()}%"))
    if filters.venue:
        stmt = stmt.where(Event.venue.ilike(f"%{filters.venue.strip()}%"))
    if filters.category:
        stmt = stmt.where(Event.category.ilike(f"%{filters.category.strip()}%"))
    if filters.start_date is not None:
        stmt = stmt.where(Event.event_datetime >= filters.start_date)
    if filters.end_date is not None:
        stmt = stmt.where(Event.event_datetime <= filters.end_date)
    if filters.min_price is not None:
        stmt = stmt.where(Event.ticket_price >= filters.min_price)
    if filters.max_price is not None:
        stmt = stmt.where(Event.ticket_price <= filters.max_price)

    stmt = stmt.order_by(Event.event_datetime.asc(), Event.id.asc())
    return list(db.scalars(stmt).all())


def update_event(db: Session, event_id: int, payload: EventUpdateRequest) -> Event:
    """Update only specified fields of an existing event while preserving seat/code invariants."""
    event = db.get(Event, event_id)
    if event is None:
        raise EventNotFoundError(f"Event with id {event_id} not found.")

    updates = payload.model_dump(exclude_unset=True)

    if "event_code" in updates and updates["event_code"] != event.event_code:
        duplicate = db.scalar(
            select(Event).where(Event.event_code == updates["event_code"], Event.id != event_id)
        )
        if duplicate is not None:
            raise DuplicateEventCodeError(
                f"Event code '{updates['event_code']}' already exists."
            )

    new_total_seats = updates.get("total_seats", event.total_seats)
    new_available_seats = updates.get("available_seats", event.available_seats)
    if new_available_seats > new_total_seats:
        raise EventValidationError("available_seats cannot exceed total_seats.")

    for field_name, field_value in updates.items():
        setattr(event, field_name, field_value)

    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateEventCodeError("Event update conflicts with existing event data.") from exc
    db.refresh(event)
    return event


def delete_event(db: Session, event_id: int) -> None:
    """Delete an event if it has no associated bookings, preventing orphaned booking history."""
    event = db.get(Event, event_id)
    if event is None:
        raise EventNotFoundError(f"Event with id {event_id} not found.")

    has_bookings = (
        db.scalar(select(Booking.id).where(Booking.event_id == event_id).limit(1)) is not None
    )
    if has_bookings:
        raise EventHasBookingsError(
            "Cannot delete an event that has existing bookings."
        )

    db.delete(event)
    db.commit()
