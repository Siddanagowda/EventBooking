"""Event management API router."""

import json
from datetime import datetime
from decimal import Decimal
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from pydantic import ValidationError
from sqlalchemy.orm import Session

from app.dependencies.auth import get_current_user, require_admin
from app.database import get_db
from app.models import User
from app.schemas.event import (
    EventCreateRequest,
    EventResponse,
    EventSearchFilters,
    EventUpdateRequest,
)
from app.services.event_service import (
    DuplicateEventCodeError,
    EventHasBookingsError,
    EventNotFoundError,
    EventValidationError,
    create_event,
    delete_event,
    list_upcoming_events,
    search_events,
    update_event,
)

router = APIRouter(prefix="/api/events", tags=["events"])


@router.post("", response_model=EventResponse, status_code=status.HTTP_201_CREATED)
def create_event_endpoint(
    payload: EventCreateRequest,
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(require_admin)],
) -> EventResponse:
    """Create a new event (Admin only)."""
    try:
        event = create_event(db, payload)
    except DuplicateEventCodeError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return EventResponse.model_validate(event)


@router.get("", response_model=list[EventResponse], status_code=status.HTTP_200_OK)
def list_events_endpoint(
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(get_current_user)],
) -> list[EventResponse]:
    """List upcoming events for authenticated users."""
    events = list_upcoming_events(db)
    return [EventResponse.model_validate(event) for event in events]


@router.get("/search", response_model=list[EventResponse], status_code=status.HTTP_200_OK)
def search_events_endpoint(
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(get_current_user)],
    name: str | None = Query(default=None, min_length=1),
    venue: str | None = Query(default=None, min_length=1),
    category: str | None = Query(default=None, min_length=1),
    start_date: datetime | None = Query(default=None),
    end_date: datetime | None = Query(default=None),
    min_price: Decimal | None = Query(default=None, ge=Decimal("0")),
    max_price: Decimal | None = Query(default=None, ge=Decimal("0")),
) -> list[EventResponse]:
    """Search upcoming events by name, venue, category, date range, and price range."""
    try:
        filters = EventSearchFilters(
            name=name,
            venue=venue,
            category=category,
            start_date=start_date,
            end_date=end_date,
            min_price=min_price,
            max_price=max_price,
        )
    except ValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=json.loads(exc.json(include_context=False)),
        ) from exc

    events = search_events(db, filters)
    return [EventResponse.model_validate(event) for event in events]


@router.put("/{event_id}", response_model=EventResponse, status_code=status.HTTP_200_OK)
def update_event_endpoint(
    event_id: int,
    payload: EventUpdateRequest,
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(require_admin)],
) -> EventResponse:
    """Update an event (Admin only)."""
    try:
        event = update_event(db, event_id, payload)
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except DuplicateEventCodeError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except EventValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(exc)
        ) from exc
    return EventResponse.model_validate(event)


@router.delete("/{event_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_event_endpoint(
    event_id: int,
    db: Annotated[Session, Depends(get_db)],
    _: Annotated[User, Depends(require_admin)],
) -> Response:
    """Delete an unbooked event (Admin only)."""
    try:
        delete_event(db, event_id)
    except EventNotFoundError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except EventHasBookingsError as exc:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
