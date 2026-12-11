# AI Usage Log — Incubyte Event Ticket Booking System

## Phase 0 — Repository Inspection & Planning
- Inspected workspace (`d:\EventBooking`), git state, tool versions, and host ports (`5432`, `5433`, `5434`, `5435`).
- Designed monorepo structure, backend module layout, schema (`User`, `Event`, `Booking`), JWT auth architecture, transactional consistency strategy, and TDD sequence.

## Phase 1 — Project Initialization & Docker PostgreSQL Setup
- Created monorepo structure (`backend/`, `frontend/`, `prompts/`), `.gitignore`, `.env.example`, `backend/.env.example`, and `docker-compose.yml`.
- Configured PostgreSQL 16 Alpine container on host port `5435` (since `5433` and `5434` were occupied) with dedicated `event_booking` DB and `booking_user`.
- Initialized FastAPI backend with virtual environment, SQLAlchemy, Alembic, Pydantic settings, `GET /health` with DB connectivity check, and Pytest/HTTPX tests via TDD.
- Initialized React + TypeScript + Vite frontend with Tailwind CSS, React Router, and Axios.

## Phase 2 — Database Schema, SQLAlchemy Models & Alembic Migrations
- Started `postgres:16-alpine` Docker container on verified free port `5435` and verified Phase 1 `/health` and DB connectivity tests (`4 passed`).
- Wrote TDD model tests (`backend/tests/conftest.py`, `backend/tests/test_models.py`) covering table/column existence, unique constraints, foreign keys, seat/price/ticket/role/status check constraints, ORM relationships, and booking `total_price` snapshot calculation (Red phase: `13 failed, 4 passed`).
- Implemented `User`, `Event`, and `Booking` SQLAlchemy models (`backend/app/models/`), updated `backend/alembic/env.py`, generated initial Alembic migration `3d17be8cdb74_create_users_events_bookings_tables.py`, applied `alembic upgrade head`, verified tables in PostgreSQL, and ran full backend test suite (`17 passed`).

## Phase 3 — User Registration, Login & JWT Authentication
- Added `bcrypt`, `pyjwt`, and `email-validator` to `backend/requirements.txt` and JWT settings (`JWT_SECRET_KEY`, `JWT_ALGORITHM`, `ACCESS_TOKEN_EXPIRE_MINUTES`) to `.env.example`, `backend/.env.example`, and `app/config.py`.
- Wrote TDD auth tests (`backend/tests/test_auth.py`) covering registration, admin role escalation prevention, duplicate email rejection, invalid inputs, bcrypt hashing, login JWT claims, invalid/expired/missing tokens, normal user access, and admin authorization (Red phase: `17 failed`).
- Implemented `app/schemas/auth.py`, `app/services/security.py`, `app/services/auth_service.py`, `app/dependencies/auth.py`, and `app/routers/auth.py` (`POST /api/auth/register`, `POST /api/auth/login`), and ran full backend suite (`34 passed`).

## Phase 4 — Event Management REST APIs
- Wrote TDD event tests (`backend/tests/test_events.py`) covering admin create/update/delete, role checks, duplicate `event_code` (409), invalid payloads, upcoming listing excluding past events, multi-criteria search (name, venue, category, date range, price range), partial update preservation, and safe deletion blocking events with bookings (Red phase: `22 failed`).
- Implemented `app/schemas/event.py`, `app/services/event_service.py`, and `app/routers/events.py` (`POST /api/events`, `GET /api/events`, `GET /api/events/search`, `PUT /api/events/{id}`, `DELETE /api/events/{id}`).

## Phase 5 — Ticket Booking & Admin Seat Management
- Wrote TDD booking & concurrency tests (`backend/tests/test_bookings.py`) covering 1/multiple tickets, strict integer validation, sold-out/past/oversell/missing-event rejections, price snapshot preservation, admin add-seats, and multi-thread PostgreSQL concurrency testing (Red phase: `25 failed, 1 passed`).
- Implemented `app/schemas/booking.py`, `app/services/booking_service.py` (with `SELECT ... FOR UPDATE` row-level locking on PostgreSQL), and `app/routers/bookings.py` (`POST /api/events/{id}/book`, `POST /api/events/{id}/add-seats`).

## Phase 6 — Booking History & Cancellation
- Wrote TDD booking history & cancellation tests (`backend/tests/test_booking_history_cancel.py`) covering user-scoped booking history with event details, cancellation seat restoration and status update, owner-only access (403), past-event rejection (400), double-cancellation rejection (409), invalid ID (404), unauthenticated access (401), and concurrent PostgreSQL cancellation safety (Red phase: `8 failed, 1 passed`).
- Implemented `BookingWithEventResponse`, `list_user_bookings`, `cancel_booking` (row-level locking on `Booking` then `Event` in one transaction), and `GET /api/bookings/me`, `POST /api/bookings/{id}/cancel`.
