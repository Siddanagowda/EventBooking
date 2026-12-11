# Test & Quality Assurance Report

Generated after Phase 10 verification against **Docker PostgreSQL 16 (`event_booking_postgres` on port `5435`)**, **FastAPI**, and **React + Vite**.

---

## 1. Backend Test Results (`pytest -v`)

- **Command:** `.\.venv\Scripts\pytest.exe -v` (from `backend/`)
- **Result:** **`91 passed` in `23.11s`** (`0` failed, `0` skipped, `1` benign `StarletteDeprecationWarning` from `fastapi.testclient`)
- **Database:** Real Docker PostgreSQL (`event_booking`); concurrency tests execute multi-threaded requests across independent `SessionLocal` database sessions.

| Test Suite | Tests Passed | Scope Verified |
|---|---|---|
| `tests/test_health.py` | 4 / 4 | Env `DATABASE_URL` & `JWT_SECRET_KEY` loading, PostgreSQL `SELECT 1`, `GET /health` `200` and `503` outage handling |
| `tests/test_models.py` | 13 / 13 | Table/column existence, unique `email` & `event_code`, check constraints (`role`, `status`, `ticket_price >= 0`, `total_seats >= 0`, `available_seats >= 0`, `available_seats <= total_seats`, `tickets > 0`), foreign keys, relationships, `total_price` snapshot |
| `tests/test_auth.py` | 17 / 17 | User registration, admin role-escalation rejection, duplicate email (`409`), invalid payloads (`422`), `bcrypt` hashing, JWT claims, invalid credentials (`401`), missing/invalid/expired tokens (`401`), normal user vs `require_admin` (`403`/`200`) |
| `tests/test_events.py` | 22 / 22 | Admin CRUD, normal-user `403`, unauthenticated `401`, duplicate `event_code` (`409`), invalid payloads (`422`), past event exclusion, search by name/venue/category/date/price + range validation, partial updates preserving unrelated fields, safe deletion (`409` on booked events) |
| `tests/test_bookings.py` | 26 / 26 | Single & multiple ticket booking, strict integer rejection (`0`, negative, `1.5`, `2.0`, string, `bool`, `None` → `422`), oversell & sold-out (`409`), past event (`400`), missing event (`404`), historical price preservation, admin add-seats (`200`), 8-thread PostgreSQL concurrent booking oversell test (`2` × `201`, `6` × `409`, `available_seats == 1`) |
| `tests/test_booking_history_cancel.py` | 9 / 9 | `GET /api/bookings/me` user isolation & nested event details, owner-only cancel (`403`), past-event cancel (`400`), double cancel (`409`), missing ID (`404`), seat restoration & status update, 6-thread PostgreSQL concurrent cancel test (`1` × `200`, `5` × `409`, seats restored once) |

- **Code Coverage:** Not measured (`pytest-cov` is not installed in `backend/requirements.txt`).

---

## 2. Frontend Test, Lint, Type-Check & Build Results

Executed from `frontend/`:

| Check | Command | Observed Result |
|---|---|---|
| **Unit & Component Tests** | `npm test` (`vitest run`) | **`22 passed`** across `3` files in `12.77s` (`0` failed, `0` skipped) |
| **Linter** | `npm run lint` (`oxlint`) | **`0 errors`**, `4 warnings` in `18ms` (`32` files) |
| **TypeScript Type Check** | `npx tsc -b --noEmit` | **Passed** (`0` errors) |
| **Production Build** | `npm run build` (`tsc -b && vite build`) | **Built** in `184ms` (`104` modules, CSS `25.39 kB`, JS `375.34 kB`) |

Frontend test breakdown:
- `src/__tests__/auth.test.tsx` (`9 passed`): Registration/login form validation, registration submit without password persistence, login + `sessionStorage` JWT storage, invalid credentials error alert, protected route & expired JWT redirects, logout clearing storage + banner, admin role guard (`403`), `404` page.
- `src/__tests__/events.test.tsx` (`6 passed`): Upcoming event cards, sold-out/started button disabled states, multi-criteria search & `Clear filters`, event details dialog + booking + seat refresh, backend booking error alert, admin-only route protection, admin create/edit/add-seats/delete flows.
- `src/__tests__/bookings.test.tsx` (`7 passed`): Booking list fields, empty state, cancel button visibility rules (hidden for cancelled and past events), confirmation dialog abort & confirm, refreshed booking list after cancel, failed cancellation error alert, fetch error handling.

- **Code Coverage:** Not measured (`@vitest/coverage-v8` is not installed).

---

## 3. Live Integration Test Results (Docker PostgreSQL + FastAPI + React)

- **Docker Health (`docker compose ps`):** `event_booking_postgres` (`postgres:16-alpine`) `Up (healthy)` on `0.0.0.0:5435->5432/tcp`.
- **15-Step End-to-End Browser Verification (`http://localhost:5173` → `http://127.0.0.1:8000`):** **15/15 steps passed** (`0` console errors, `0` HTTP `>= 400` responses):
  1. Admin login (`e2e_admin@example.com`), created event `E2E-101` (`E2E Symphony Gala`, `$40.00`, `10` seats), edited venue to `Grand E2E Hall`, added `5` seats (`15 / 15`), created & deleted `E2E-DEL`, logged out.
  2. Registered normal user (`e2e_user@example.com`), logged in, verified `E2E Symphony Gala` (`15 seats available`), searched `"E2E Symphony"` and cleared filters, booked `3` tickets (`12 seats available`), viewed `My Bookings` (`confirmed`, `3` tickets, `$120.00`), cancelled via confirmation modal (`cancelled`), and verified `Dashboard` restored `15 seats available`.
  3. All temporary E2E records and server processes were cleaned up afterward.

---

## 4. Known Limitations & Remaining Findings

1. **Low — Admin login default redirect:** Because [LoginPage.tsx](file:///d:/EventBooking/frontend/src/pages/LoginPage.tsx) evaluates `if (isAuthenticated) return <Navigate to="/dashboard" replace />` as soon as `AuthContext` updates state, an admin signing in lands on `/dashboard` rather than `/admin` and uses the `Admin Console` navbar link to enter `/admin`.
2. **Low — Linter warnings (`0` errors):** `oxlint` reports `react(only-export-components)` in `src/context/AuthContext.tsx` (`useAuth` hook export) and `react(set-state-in-effect)` for initial async `useEffect` loads in `DashboardPage.tsx`, `AdminPage.tsx`, and `MyBookingsPage.tsx`.
3. **Informational — Test dependency deprecation warning:** Pytest emits 1 `StarletteDeprecationWarning` regarding `httpx` vs `httpx2` in `fastapi.testclient`.
4. **Informational — Container scope:** `docker-compose.yml` containerizes PostgreSQL (`postgres:16-alpine`), while FastAPI and Vite run via local runtime commands; code coverage plugins (`pytest-cov` / `@vitest/coverage-v8`) are not configured.
