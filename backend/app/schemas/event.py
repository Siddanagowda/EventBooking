"""Event Pydantic request, query, and response schemas."""

from datetime import datetime, timezone
from decimal import Decimal

from pydantic import BaseModel, ConfigDict, Field, ValidationInfo, field_validator, model_validator


def _normalize_utc(dt: datetime) -> datetime:
    """Normalize naive or offset-aware datetime to UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _strip_non_blank(value: str, field_name: str) -> str:
    """Strip whitespace and reject blank strings."""
    stripped = value.strip()
    if not stripped:
        raise ValueError(f"{field_name} must not be blank.")
    return stripped


class EventCreateRequest(BaseModel):
    """Payload for creating a new event."""

    event_code: str = Field(..., min_length=1, max_length=64)
    name: str = Field(..., min_length=1, max_length=200)
    venue: str = Field(..., min_length=1, max_length=255)
    category: str = Field(..., min_length=1, max_length=100)
    description: str | None = None
    event_datetime: datetime
    ticket_price: Decimal = Field(..., ge=Decimal("0"), max_digits=10, decimal_places=2)
    total_seats: int = Field(..., gt=0)
    available_seats: int | None = Field(default=None, ge=0)

    @field_validator("event_code", "name", "venue", "category")
    @classmethod
    def validate_required_text(cls, value: str, info: ValidationInfo) -> str:
        """Ensure required text fields are non-blank."""
        return _strip_non_blank(value, info.field_name or "field")

    @field_validator("event_datetime")
    @classmethod
    def validate_future_datetime(cls, value: datetime) -> datetime:
        """Ensure event_datetime is valid and in the future."""
        normalized = _normalize_utc(value)
        if normalized <= datetime.now(timezone.utc):
            raise ValueError("event_datetime must be in the future.")
        return normalized

    @model_validator(mode="after")
    def validate_seats(self) -> "EventCreateRequest":
        """Default available_seats to total_seats and validate upper bound."""
        if self.available_seats is None:
            self.available_seats = self.total_seats
        elif self.available_seats > self.total_seats:
            raise ValueError("available_seats cannot exceed total_seats.")
        return self


class EventUpdateRequest(BaseModel):
    """Partial or full update payload for an existing event."""

    event_code: str | None = Field(default=None, min_length=1, max_length=64)
    name: str | None = Field(default=None, min_length=1, max_length=200)
    venue: str | None = Field(default=None, min_length=1, max_length=255)
    category: str | None = Field(default=None, min_length=1, max_length=100)
    description: str | None = None
    event_datetime: datetime | None = None
    ticket_price: Decimal | None = Field(default=None, ge=Decimal("0"), max_digits=10, decimal_places=2)
    total_seats: int | None = Field(default=None, gt=0)
    available_seats: int | None = Field(default=None, ge=0)

    @field_validator(
        "event_code",
        "name",
        "venue",
        "category",
        "event_datetime",
        "ticket_price",
        "total_seats",
        "available_seats",
    )
    @classmethod
    def reject_null_for_required_fields(cls, value: object, info: ValidationInfo) -> object:
        """Reject explicit null values for non-nullable event fields."""
        if value is None:
            raise ValueError(f"{info.field_name} cannot be null.")
        if isinstance(value, str):
            return _strip_non_blank(value, info.field_name or "field")
        if isinstance(value, datetime):
            normalized = _normalize_utc(value)
            if normalized <= datetime.now(timezone.utc):
                raise ValueError("event_datetime must be in the future.")
            return normalized
        return value


class EventSearchFilters(BaseModel):
    """Validated search query filters for events."""

    name: str | None = Field(default=None, min_length=1)
    venue: str | None = Field(default=None, min_length=1)
    category: str | None = Field(default=None, min_length=1)
    start_date: datetime | None = None
    end_date: datetime | None = None
    min_price: Decimal | None = Field(default=None, ge=Decimal("0"))
    max_price: Decimal | None = Field(default=None, ge=Decimal("0"))

    @field_validator("start_date", "end_date")
    @classmethod
    def normalize_dates(cls, value: datetime | None) -> datetime | None:
        """Normalize date bounds to UTC when supplied."""
        if value is None:
            return None
        return _normalize_utc(value)

    @model_validator(mode="after")
    def validate_ranges(self) -> "EventSearchFilters":
        """Ensure date and price bounds are ordered."""
        if self.start_date is not None and self.end_date is not None:
            if self.start_date > self.end_date:
                raise ValueError("start_date cannot be after end_date.")
        if self.min_price is not None and self.max_price is not None:
            if self.min_price > self.max_price:
                raise ValueError("min_price cannot be greater than max_price.")
        return self


class EventResponse(BaseModel):
    """Public event representation."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    event_code: str
    name: str
    venue: str
    category: str
    description: str | None
    event_datetime: datetime
    ticket_price: Decimal
    total_seats: int
    available_seats: int
    created_at: datetime
    updated_at: datetime
