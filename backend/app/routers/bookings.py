"""Ticket booking and admin seat management API router."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies.auth import get_current_user, require_admin
from app.models import User
from app.schemas.booking import (
    AddSeatsRequest,
    BookingCreateRequest,
    BookingResponse,
    BookingWithEventResponse,
)
from app.schemas.event import EventResponse
from app.services.booking_service import (
    BookingAlreadyCancelledError,
    BookingForbiddenError,
    BookingNotFoundError,
    CancellationNotAllowedError,
    InsufficientSeatsError,
    PastEventBookingError,
    add_event_seats,
    book_tickets,
    cancel_booking,
    list_user_bookings,
)
from app.services.event_service import EventNotFoundError

router = APIRouter(prefix="/api/events", tags=["bookings"])
user_bookings_router = APIRouter(prefix="/api/bookings", tags=["bookings"])


@router.post(
    "/{event_id}/book",
    response_model=BookingResponse,
    status_code=status.HTTP_201_CREATED,
)
def book_event_endpoint(
    event_id: int,
    payload: BookingCreateRequest,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> BookingResponse:
    """Book one or more tickets for an upcoming event."""
    try:
        booking = book_tickets(
            db,
            event_id=event_id,
            user_id=current_user.id,
            tickets=payload.tickets,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except PastEventBookingError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except InsufficientSeatsError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc

    return BookingResponse.model_validate(booking)


@router.post(
    "/{event_id}/add-seats",
    response_model=EventResponse,
    status_code=status.HTTP_200_OK,
)
def add_seats_endpoint(
    event_id: int,
    payload: AddSeatsRequest,
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(require_admin)],
) -> EventResponse:
    """Increase total and available seat capacity for an event (Admin only)."""
    try:
        event = add_event_seats(
            db,
            event_id=event_id,
            seats=payload.seats,
        )
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc

    return EventResponse.model_validate(event)


@user_bookings_router.get(
    "/me",
    response_model=list[BookingWithEventResponse],
    status_code=status.HTTP_200_OK,
)
def get_my_bookings_endpoint(
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[BookingWithEventResponse]:
    """Return booking history for the authenticated user."""
    bookings = list_user_bookings(db, user_id=current_user.id)
    return [BookingWithEventResponse.model_validate(booking) for booking in bookings]


@user_bookings_router.post(
    "/{booking_id}/cancel",
    response_model=BookingWithEventResponse,
    status_code=status.HTTP_200_OK,
)
def cancel_booking_endpoint(
    booking_id: int,
    db: Annotated[Session, Depends(get_db)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> BookingWithEventResponse:
    """Cancel a confirmed booking owned by the authenticated user."""
    try:
        booking = cancel_booking(
            db,
            booking_id=booking_id,
            user_id=current_user.id,
        )
    except BookingNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except BookingForbiddenError as exc:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except CancellationNotAllowedError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except BookingAlreadyCancelledError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc

    return BookingWithEventResponse.model_validate(booking)
