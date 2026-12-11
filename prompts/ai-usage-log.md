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
