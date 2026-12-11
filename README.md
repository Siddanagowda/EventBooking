# StagePass — Event Ticket Booking System

A full-stack, TDD-engineered Event Ticket Booking System built with **FastAPI**, **PostgreSQL**, **SQLAlchemy**, **Alembic**, **React**, **TypeScript**, and **Tailwind CSS**.

---

## 1. Project Overview

StagePass enables users to browse and search upcoming ticketed events, reserve seats with real-time PostgreSQL concurrency protection against overselling, review their booking history, and cancel eligible bookings before an event begins. Administrators can manage the event catalog (create, edit, delete unbooked events, and expand seat capacity) through a role-protected console.

---

## 2. Features

- **Authentication & Role-Based Authorization**:
  - Public user registration (`user` role enforced; role-escalation attempts ignored) and JWT login.
  - `bcrypt` password hashing and stateless HS256 JWT access tokens with signature and expiration validation.
- **Event Discovery & Administration**:
  - Upcoming event listing (automatically excluding past events).
  - Multi-criteria search and filtering by event name, venue, category, date range, and price range, plus filter clearing.
  - Event details modal with real-time seat availability.
  - Admin-only event creation, partial/full updates (without overwriting unrelated fields), safe deletion (blocks deletion when booking history exists), and seat capacity expansion.
- **Ticket Booking & Cancellation**:
  - Atomic ticket booking with PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) to prevent overselling under concurrent requests.
  - Booking `total_price` snapshot captured from `event.ticket_price` at booking time.
  - Personal booking history (`GET /api/bookings/me`) showing confirmed and cancelled reservations.
  - Atomic booking cancellation (`POST /api/bookings/{id}/cancel`) with owner verification, pre-event deadline enforcement, and single-use seat restoration protected against concurrent double-cancellation.

---

## 3. Technology Stack

| Layer | Technology |
|---|---|
| **Backend API** | Python 3.13, FastAPI, Uvicorn, Pydantic v2, Pydantic Settings |
| **Database & ORM** | PostgreSQL 16 (Docker), SQLAlchemy 2.x, Alembic, Psycopg 3 |
| **Security** | `bcrypt`, `PyJWT` (HS256), `email-validator` |
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Axios |
| **Backend Testing** | Pytest, HTTPX / FastAPI `TestClient` (against real PostgreSQL) |
| **Frontend Testing & Lint** | Vitest, React Testing Library, `@testing-library/user-event`, `jsdom`, `oxlint` |
| **Infrastructure** | Docker Compose |

---

## 4. Architecture Overview

- **Backend (`backend/app/`)**: Layered architecture separating HTTP routing (`routers/`), request/response validation (`schemas/`), authentication/authorization dependencies (`dependencies/`), transactional business logic (`services/`), and persistence (`models/`, `database.py`). Business rules and database locking live in the service layer rather than route handlers.
- **Frontend (`frontend/src/`)**: Single-page application using `AuthContext` (`sessionStorage` token persistence with expiration checks and Axios 401 auto-logout), `ProtectedRoute` for auth and role guards, typed API wrappers (`src/api/`), and modular Tailwind-styled pages/components.
- **Database**: Dedicated containerized PostgreSQL 16 instance (`event_booking` database, `booking_user`) isolated from any existing host PostgreSQL services.

---

## 5. Project Directory Structure

```text
EventBooking/
├── backend/
│   ├── alembic/
│   │   ├── versions/          # Alembic schema migrations
│   │   └── env.py             # Dynamic DATABASE_URL & metadata loader
│   ├── app/
│   │   ├── dependencies/      # get_current_user, require_admin
│   │   ├── models/            # Base/mixins, User, Event, Booking ORM models
│   │   ├── routers/           # auth, events, bookings API routers
│   │   ├── schemas/           # Pydantic v2 DTOs & validators
│   │   ├── services/          # security, auth_service, event_service, booking_service
│   │   ├── config.py          # Pydantic Settings loaded from .env / env vars
│   │   ├── database.py        # SQLAlchemy engine, SessionLocal, get_db, health check
│   │   └── main.py            # FastAPI app, CORS, /health, router registration
│   ├── tests/                 # Pytest suites (health, models, auth, events, bookings, history/cancel)
│   ├── alembic.ini
│   ├── pytest.ini
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── __tests__/         # Vitest + React Testing Library test suites
│   │   ├── api/               # Axios client & auth/events/bookings API modules
│   │   ├── components/        # Layout, ProtectedRoute, event & admin modals/cards
│   │   ├── context/           # AuthContext provider
│   │   ├── pages/             # Home, Login, Register, Dashboard, MyBookings, Admin, NotFound
│   │   ├── test/              # Vitest setup
│   │   ├── types/             # TypeScript domain interfaces
│   │   ├── utils/             # Token helpers & formatting utilities
│   │   ├── App.tsx
│   │   └── main.tsx
│   ├── .env.example
│   ├── package.json
│   └── vitest.config.ts
├── docs/
│   └── screenshots/           # Application UI screenshots
├── prompts/
│   ├── README.md              # Prompt history provenance & redaction notes
│   ├── ai-usage-log.md        # Phase-by-phase AI work log
│   └── session-transcript.jsonl
├── docker-compose.yml
├── .env.example
├── .gitignore
├── README.md
└── TEST_REPORT.md
```

---

## 6. Database Schema Explanation

Three core tables are managed via Alembic migrations in PostgreSQL:

1. **`users`** (`User`)
   - `id` (PK), `name`, `email` (`UNIQUE`, indexed), `hashed_password`, `role` (`CHECK (role IN ('user', 'admin'))`), `created_at`, `updated_at`.
2. **`events`** (`Event`)
   - `id` (PK), `event_code` (`UNIQUE`, indexed), `name`, `venue`, `category` (indexed), `description` (nullable), `event_datetime` (timezone-aware, indexed), `ticket_price` (`Numeric(10, 2)`), `total_seats`, `available_seats`, `created_at`, `updated_at`.
   - Check constraints: `ticket_price >= 0`, `total_seats >= 0`, `available_seats >= 0`, `available_seats <= total_seats`.
3. **`bookings`** (`Booking`)
   - `id` (PK), `user_id` (FK → `users.id`, `ON DELETE RESTRICT`, indexed), `event_id` (FK → `events.id`, `ON DELETE RESTRICT`, indexed), `tickets` (`CHECK (tickets > 0)`), `total_price` (`Numeric(10, 2)`, `CHECK (total_price >= 0)`), `booked_at`, `status` (`CHECK (status IN ('confirmed', 'cancelled'))`, indexed).
   - `total_price` stores `event.ticket_price * tickets` at booking time so later event price updates never mutate historical booking totals.

---

## 7. API Endpoint Documentation

| Method | Endpoint | Auth | Purpose | Status Codes |
|---|---|---|---|---|
| `GET` | `/health` | Public | Service & PostgreSQL connectivity check | `200`, `503` |
| `POST` | `/api/auth/register` | Public | Register a normal `user` account | `201`, `409`, `422` |
| `POST` | `/api/auth/login` | Public | Authenticate credentials & return JWT | `200`, `401`, `422` |
| `GET` | `/api/events` | Authenticated | List upcoming events chronologically | `200`, `401` |
| `GET` | `/api/events/search` | Authenticated | Filter upcoming events (`name`, `venue`, `category`, `start_date`, `end_date`, `min_price`, `max_price`) | `200`, `401`, `422` |
| `POST` | `/api/events` | Admin | Create a new upcoming event | `201`, `401`, `403`, `409`, `422` |
| `PUT` | `/api/events/{id}` | Admin | Partially or fully update an event | `200`, `401`, `403`, `404`, `409`, `422` |
| `DELETE` | `/api/events/{id}` | Admin | Delete an unbooked event (`409` if bookings exist) | `204`, `401`, `403`, `404`, `409` |
| `POST` | `/api/events/{id}/book` | Authenticated | Book integer ticket count (`{"tickets": N}`) | `201`, `400`, `401`, `404`, `409`, `422` |
| `POST` | `/api/events/{id}/add-seats` | Admin | Increase `total_seats` & `available_seats` (`{"seats": N}`) | `200`, `401`, `403`, `404`, `422` |
| `GET` | `/api/bookings/me` | Authenticated | List authenticated user's bookings with event details | `200`, `401` |
| `POST` | `/api/bookings/{id}/cancel` | Owner | Cancel confirmed upcoming booking & restore seats | `200`, `400`, `401`, `403`, `404`, `409` |

---

## 8. Authentication and Authorization

- **Password Security**: Passwords are hashed using `bcrypt` with per-password salts (`app/services/security.py`). Plain-text passwords and `hashed_password` are never returned by API schemas or persisted in the frontend.
- **JWT Tokens**: Signed using `JWT_SECRET_KEY` and `HS256` with `sub` (user ID), `email`, `role`, `iat`, and `exp` claims.
- **Backend Dependencies**: `get_current_user` validates Bearer tokens against signature, expiration, and PostgreSQL user lookup (`401` on invalid/missing/expired tokens). `require_admin` enforces `user.role == "admin"` (`403` otherwise).
- **Frontend Token Storage Trade-off**: The SPA stores the Bearer JWT and minimal non-sensitive user metadata (`id`, `name`, `email`, `role`) in `sessionStorage` rather than `localStorage` so sessions remain tab-scoped and clear on tab/browser close. While `HttpOnly; Secure; SameSite` cookies would further isolate tokens from XSS (requiring cookie-issuing backend endpoints), risk is mitigated by avoiding raw HTML injection, validating `exp` before trusting stored sessions, and clearing state immediately on `401` responses.

---

## 9. Booking and Cancellation Business Rules

- **Booking (`book_tickets`)**:
  - Ticket count must be a strict positive integer (`StrictInt >= 1`; decimals such as `2.0`/`1.5`, booleans, strings, `0`, and negative numbers return `422`).
  - Transaction locks the target `Event` row via `SELECT ... FOR UPDATE` (`with_for_update()`), ensuring concurrent booking requests serialize in PostgreSQL and never oversell.
  - Rejects past events (`400`) and sold-out / insufficient capacity (`409`).
  - Decrements `available_seats`, snapshots `total_price = ticket_price * tickets`, and inserts a `confirmed` `Booking` in one atomic transaction.
- **Seat Expansion (`add_event_seats`)**:
  - Admin-only; locks the `Event` row (`FOR UPDATE`) and increments both `total_seats` and `available_seats` while preserving existing bookings.
- **Cancellation (`cancel_booking`)**:
  - Locks `Booking` (`FOR UPDATE`) then `Event` (`FOR UPDATE`) in a consistent deadlock-free order inside one transaction.
  - Verifies booking ownership (`403` for non-owners), non-cancelled status (`409` on double cancellation), and upcoming `event_datetime` (`400` after event start).
  - Updates `status` to `cancelled` (retaining audit history) and returns `booking.tickets` to `event.available_seats`.
- **Safe Event Deletion (`delete_event`)**:
  - Refuses deletion (`409 Conflict`) if any booking references the event, matching `ON DELETE RESTRICT` foreign keys.

---

## 10. Docker PostgreSQL Setup

`docker-compose.yml` provisions an isolated `postgres:16-alpine` container (`event_booking_postgres`) with persistent volume `postgres_data`, dedicated database `event_booking`, dedicated user `booking_user`, health check (`pg_isready`), and configurable host port mapping `"${POSTGRES_HOST_PORT:-5433}:5432"`.

> **Port Note:** On the local development host, ports `5433` and `5434` were occupied by pre-existing services, so local `.env` sets `POSTGRES_HOST_PORT=5435` without disturbing existing PostgreSQL services.

```powershell
# Verify port availability (default 5433, or chosen free port e.g. 5435)
Get-NetTCPConnection -LocalPort 5433,5435 -ErrorAction SilentlyContinue

# Start PostgreSQL container
docker compose up -d postgres

# Check container health
docker compose ps
```

---

## 11. Backend Setup Instructions

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\alembic.exe upgrade head
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```

---

## 12. Frontend Setup Instructions

```powershell
cd frontend
npm install --legacy-peer-deps
npm run dev
```

*(Note: `--legacy-peer-deps` avoids an npm v10 peer-dependency resolution conflict observed with Vite 8.)*

---

## 13. Environment Variable Documentation

Copy `.env.example` to `.env` at the repository root (never commit `.env`):

| Variable | Description | Example / Default |
|---|---|---|
| `POSTGRES_DB` | PostgreSQL database name | `event_booking` |
| `POSTGRES_USER` | Dedicated PostgreSQL user | `booking_user` |
| `POSTGRES_PASSWORD` | PostgreSQL password (required by Compose) | `replace_with_secure_password` |
| `POSTGRES_HOST_PORT` | Host port mapped to container `5432` | `5433` (or `5435` if busy) |
| `DATABASE_URL` | SQLAlchemy PostgreSQL connection string | `postgresql+psycopg://booking_user:...@localhost:5435/event_booking` |
| `JWT_SECRET_KEY` | HS256 JWT signing secret (required, no fallback) | Long random string |
| `JWT_ALGORITHM` | JWT signing algorithm | `HS256` |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | JWT expiration window in minutes | `60` |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:5173` |
| `VITE_API_BASE_URL` | Frontend API base URL (optional in `frontend/.env`) | `http://localhost:8000` |

---

## 14. Running Migrations

```powershell
cd backend
.\.venv\Scripts\alembic.exe upgrade head
```

---

## 15. Running Tests

```powershell
# Backend tests (from backend/, against Docker PostgreSQL)
.\.venv\Scripts\pytest.exe -v

# Frontend tests, lint, type check, and build (from frontend/)
npm test
npm run lint
npx tsc -b --noEmit
npm run build
```

---

## 16. Screenshots of the Application

### Login
![Login Page](docs/screenshots/01-login.png)

### Registration
![Registration Page](docs/screenshots/02-register.png)

### Event Dashboard
![Event Dashboard](docs/screenshots/03-event-dashboard.png)

### Event Search & Filtering
![Event Search](docs/screenshots/04-event-search.png)

### Event Details Modal
![Event Details](docs/screenshots/05-event-details.png)

### Ticket Booking Confirmation
![Booking Flow](docs/screenshots/06-booking-flow.png)

### My Bookings & Cancellation
![My Bookings](docs/screenshots/07-my-bookings.png)

### Admin Dashboard
![Admin Dashboard](docs/screenshots/08-admin-dashboard.png)