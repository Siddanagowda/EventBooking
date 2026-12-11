"""Booking and seat management Pydantic schemas."""

from datetime import datetime
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, StrictInt

from app.schemas.event import EventResponse


class BookingCreateRequest(BaseModel):
    """Payload for booking tickets on an event."""

    tickets: StrictInt = Field(..., ge=1)


class AddSeatsRequest(BaseModel):
    """Payload for adding capacity to an event."""

    seats: StrictInt = Field(..., ge=1)


class BookingResponse(BaseModel):
    """Public representation of a ticket booking."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    event_id: int
    tickets: int
    total_price: Decimal
    booked_at: datetime
    status: str


class BookingWithEventResponse(BookingResponse):
    """Booking representation enriched with nested event details."""

    event: EventResponse
