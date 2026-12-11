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

## Phase 7 — Frontend Foundation & Authentication UI
- Installed Vitest, `@testing-library/react`, `@testing-library/jest-dom`, `@testing-library/user-event`, `@testing-library/dom`, and `jsdom`.
- Implemented JWT session utilities (`frontend/src/utils/token.ts` using tab-scoped `sessionStorage` with client-side `exp`/claim checks and documented XSS/persistence trade-offs), Axios request/401-logout interceptors (`frontend/src/api/client.ts`), auth API calls (`frontend/src/api/auth.ts`), `AuthContext`, and `ProtectedRoute` (with role-based access control).
- Implemented responsive `Layout`, `HomePage`, `LoginPage`, `RegisterPage`, `DashboardPage` & `AdminPage` shells, and `NotFoundPage`.
- Verified with Vitest + React Testing Library (`9 passed`), `tsc -b && vite build`, `oxlint`, and live end-to-end browser verification against the FastAPI + PostgreSQL backend.

## Phase 8 — Event Browsing, Searching, Booking & Event Administration UI
- Added event/booking TypeScript types (`frontend/src/types/event.ts`), API wrappers (`frontend/src/api/events.ts`), and formatting utilities (`frontend/src/utils/format.ts`).
- Built user event browsing, multi-criteria search/filter bar, clear filters, event details modal, and ticket booking controls (`EventCard.tsx`, `EventSearchBar.tsx`, `EventDetailsModal.tsx`, `DashboardPage.tsx`), disabling booking for sold-out or started events and refreshing seat availability after booking.
- Built admin event management dashboard (`AdminPage.tsx`, `EventFormModal.tsx`, `AddSeatsModal.tsx`, `ConfirmDialog.tsx`) for creating, editing, deleting (with confirmation dialog), and adding seats to events.
- Added Phase 8 Vitest + RTL tests (`frontend/src/__tests__/events.test.tsx`); full frontend suite (`15 passed`), production build, and `oxlint` (`0 errors`) all succeeded.

## Phase 9 — My Bookings & Cancellation UI
- Added `BookingWithEventItem` type (`frontend/src/types/event.ts`) and booking API helpers (`frontend/src/api/bookings.ts`: `fetchMyBookings`, `cancelBooking`).
- Implemented `MyBookingsPage` (`frontend/src/pages/MyBookingsPage.tsx`) displaying event details, ticket count, total price, booking date, backend-sourced status (`confirmed` / `cancelled`), loading/empty/error states, cancel button visibility rules (hidden for cancelled or past events), confirmation dialog before cancellation, and list refresh after cancellation.
- Added `/bookings` protected route (`App.tsx`) and `My Bookings` navigation links (`Layout.tsx`), and wrote Vitest + RTL tests (`frontend/src/__tests__/bookings.test.tsx`; full frontend suite `22 passed`, build and lint passing with `0 errors`).

## Phase 10 — System Integration, Testing & Quality Assurance
- Executed full backend test suite (`91 passed` in `23.11s`) covering auth, role authorization, events CRUD/search, ticket booking, add-seats, booking history/cancellation, DB constraints, and multi-thread PostgreSQL concurrency.
- Executed full frontend test suite (`22 passed` across 3 files in `12.77s`), `oxlint` (`0 errors`, `4 warnings`), `tsc -b --noEmit` (`0 errors`), and `vite build` (`184ms`).
- Executed full 15-step live E2E integration journey in the browser against FastAPI (`127.0.0.1:8000`), Vite (`localhost:5173`), and Docker PostgreSQL (`5435`), verifying admin event lifecycle + user registration/login/search/book/cancel/seat-restoration.
- Audited source code for secrets, `console.log`, and unused code, and documented remaining low-severity findings.

## Phase 11 — Assessment Submission Preparation
- Captured 8 genuine live application screenshots into `docs/screenshots/` (`01-login.png` through `08-admin-dashboard.png`).
- Exported and redacted the complete unedited Antigravity conversation history (`prompts/session-transcript.jsonl`, `593` entries) and added `prompts/README.md` documenting tool provenance and redactions.
- Created comprehensive `README.md` (with `My AI Usage` section, schema, API docs, setup, screenshots) and `TEST_REPORT.md` using verified command outputs.
- Verified `.env` is ignored by Git, Docker PostgreSQL is healthy, migrations are at `head`, and all backend/frontend tests pass.
