# Event Ticket Booking System

A full-stack ticket booking app, built test-first for the Incubyte TDD kata.
People browse upcoming events, reserve seats and get a ticket; admins manage the
events. The hard part it takes care of is that many people can ask for the last
seats at once, and no seat may be sold twice.

**Live demo:** <https://event-ticketer-ten.vercel.app> (the free backend may take a
minute to wake on the first request).

## Screenshots

| Events | Booking dialog |
| --- | --- |
| ![Upcoming events with search filters](docs/screenshots/events.png) | ![Booking dialog with two seats held](docs/screenshots/booking-dialog.png) |

| Ticket | Admin |
| --- | --- |
| ![Ticket with a QR code](docs/screenshots/ticket.png) | ![Admin event management](docs/screenshots/admin.png) |

## Features

- Register and log in (JWT)
- Browse upcoming events; search by name, venue, category, date and price
- Reserve seats for 5 minutes, then confirm or cancel; a refresh resumes the hold
- My bookings, cancellation before the event starts
- Printable ticket with a QR code of the booking id
- Admin: add, edit and delete events, and add seats
- A notification record for every booking and cancellation, written by a job queue

## Tech stack

| Part | Used |
| --- | --- |
| Backend | Node.js, TypeScript (strict, ESM), Express 5, Zod, JWT, bcrypt |
| Database | PostgreSQL (Neon), Drizzle ORM over node-postgres |
| Queue | pg-boss, in the same database |
| Frontend | React, Vite, Tailwind CSS, React Router, TanStack Query |
| Tests | Vitest, Supertest, Testing Library, MSW |

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    UI[React SPA]
  end
  subgraph Server["Node server (one process)"]
    R[Routes: HTTP and validation] --> S[Services: business rules]
    S --> Q[Repositories: queries]
    W[Workers: notifications, hold expiry]
  end
  subgraph Postgres
    T[(App tables)]
    J[(pgboss schema)]
  end
  UI -- "JSON over /api, Bearer token" --> R
  Q --> T
  Q -- "job added in the same transaction" --> J
  J --> W
  W --> T
```

The backend is split into feature modules (`auth`, `events`, `bookings`,
`notifications`). `createApp` receives its dependencies, including a clock, so
tests can control time. Errors always look like
`{ "error": { "code": "...", "message": "..." } }`.

```
backend/src/     config, db, modules, queue, scripts, shared
backend/drizzle/ SQL migrations
backend/tests/
frontend/src/    pages, components, lib
frontend/tests/
docs/
```

## Setup

You need Node.js 22.13 or newer, and two empty PostgreSQL databases: one for the
app and one for tests. **The test database is wiped on every test run.** With
Neon, use the direct connection string, not the pooler one.

### Backend

```sh
git clone <repository-url>
cd <repository-folder>/backend
npm ci
cp .env.example .env      # PowerShell: Copy-Item .env.example .env
```

Fill in `backend/.env`:

| Variable | Needed for | Value |
| --- | --- | --- |
| `DATABASE_URL` | server, migrations, seeds | app database connection string |
| `TEST_DATABASE_URL` | tests | a different database |
| `JWT_SECRET` | server | at least 32 random characters |
| `PORT` | server | optional, 3000 by default |
| `SEED_ADMIN_EMAIL` | admin seed | the first admin's email |
| `SEED_ADMIN_PASSWORD` | admin seed | 8 characters or more |

To generate a secret:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Then create the tables, add the data and start the server:

```sh
npm run db:migrate     # create the tables
npm run db:seed        # create the first admin
npm run db:seed:demo   # add demo events
npm run dev            # http://localhost:3000
```

The queue creates its own `pgboss` schema when the server first starts.
`npm run build` then `npm start` runs the compiled server.

### Frontend

In a second terminal, from the repository folder:

```sh
cd frontend
npm ci
npm run dev            # http://localhost:5173
```

It needs no `.env`. The dev server forwards `/api` to `http://localhost:3000`;
set `API_PROXY_TARGET` if the backend is elsewhere. `npm run build` writes static
files to `dist/`, which must be served from the same origin as the API.

Log in with the seeded admin to manage events, or register for an ordinary
account. The demo event "Open Mic Night" starts 15 minutes after seeding, so you
can watch booking close. Running the demo seed again moves the dates forward.

## Tests

```sh
cd backend
npm test               # or: npm run test:coverage

cd ../frontend
npm test               # or: npm run test:coverage
```

Backend tests use `TEST_DATABASE_URL` and migrate it themselves; they refuse to
run if it names the same database as `DATABASE_URL`. Frontend tests need no
server or database. `npm run lint` and `npm run typecheck` work in both folders.

The latest full run, with output and coverage, is in
[docs/test-report.md](docs/test-report.md).

## API

All paths start with `/api`. Protected requests send
`Authorization: Bearer <token>`; register and login return the token.

| Method and path | Access | Does |
| --- | --- | --- |
| `GET /health` | Public | Says the server is up |
| `POST /auth/register` | Public | `{ name, email, password }` |
| `POST /auth/login` | Public | `{ email, password }` |
| `GET /events` | Logged in | Upcoming events |
| `GET /events/search` | Logged in | `name`, `venue`, `category`, `from`, `to`, `minPrice`, `maxPrice` |
| `POST /events` | Admin | Add an event |
| `PUT /events/:id` | Admin | Replace an event's details (not its seats) |
| `DELETE /events/:id` | Admin | Delete an event with no bookings or live holds |
| `POST /events/:id/add-seats` | Admin | `{ seats }` |
| `POST /events/:id/book` | Logged in | Book directly, `{ tickets }` |
| `POST /events/:id/hold` | Logged in | Hold seats, `{ tickets }` |
| `GET /holds/me` | Logged in | Your unfinished holds |
| `POST /holds/:id/confirm` | Hold owner | Turn a hold into a booking |
| `POST /holds/:id/release` | Hold owner | Give held seats back |
| `GET /bookings/me` | Logged in | Your bookings |
| `POST /bookings/:id/cancel` | Booking owner | Cancel before the event starts |

`POST /events/:id/book` is the direct endpoint the brief asks for. The web app
does not use it: it holds seats first, then confirms. Both create the booking
and its notification job with the same code.

## How booking stays correct

### Locking

Every booking runs in one transaction that first locks the event row
(`SELECT ... FOR UPDATE`), then checks the time and the seats, then writes.
Requests for one event therefore take turns. Anything that also needs a booking
or hold row locks the **event first**, so two transactions cannot deadlock. A
database check constraint backs this up. More detail, and the alternative
considered, in [docs/concurrency.md](docs/concurrency.md).

### Holds

A hold takes seats at once and lasts 5 minutes, so at any moment total seats =
available + confirmed tickets + active holds.

```mermaid
stateDiagram-v2
  [*] --> active: hold (seats taken)
  active --> confirmed: confirm (booking created, held price)
  active --> released: cancel or close (seats returned)
  active --> expired: 5 minutes (seats returned)
```

Confirm, release and expiry lock the event, then the hold, and read the status
only after that. The first one wins, so seats come back exactly once. Confirm
checks the expiry time itself and does not rely on the job. A user has at most
one active hold per event, and an event with held seats cannot be deleted.

### Queue

pg-boss keeps jobs in the same Postgres database, so a job is added in the same
transaction as the change it belongs to: both happen or neither does. Jobs carry
ids only, no personal data.

- `booking-notifications`: a worker saves a notification row. It is unique per
  booking and type, so a repeated job does no harm. Up to 5 retries.
- `seat-hold-expiry`: delayed by 5 minutes; returns the seats if the hold is
  still active. Up to 10 retries.

The workers run inside the server process and start and stop with it.

## Known limitations

**Booking and admin**

- Expired holds are cleaned up only while the server is awake. If it is stopped
  or asleep (as on some free hosting), their seats stay taken until it runs again.
- Nothing limits how many events one user can hold seats for at once.
- A direct `POST /book` charges the price at the moment of booking. The web app
  confirms a hold, at the price shown when the seats were reserved.
- Add-seats and edit can succeed just after an event has started, if a booking was
  holding the event across the start time.
- If an admin closes a slow-saving event form and opens another, the first save
  finishing closes the second form.
- Saving an edit drops the seconds from the start time.
- Re-running the demo seed moves demo events that have started back into the
  future, bookings included.
- The notification is a database row; no email or message is sent.

**Accounts and input**

- Login and registration have no rate limit.
- A five-digit year in a date field makes Search or Save do nothing, with no
  message.
- A late "session expired" reply for an old token can log out a newer session.

**Tests**

- Nothing tests that a failed booking rolls back its seats.
- Nothing tests that logging out clears the previous user's cached data.
- The "price paid" test in My Bookings uses the same current and booked price.
- The "Filters" button on small screens has no test.

## My AI Usage

### Tools

**Claude Code**, Anthropic's coding agent, with Claude Sonnet 5.5. It wrote the
code, tests, commits and docs in this repository, and every commit names it as
co-author.

### How I used it

- **Setup:** project rules in `CLAUDE.md`, a requirements checklist taken from the
  brief, and the decisions the brief leaves open.
- **TDD:** for each endpoint I asked for failing tests first, committed as
  `test:`, then the implementation as `feat:`. The AI wrote both.
- **Frontend:** the React app, with its tests, from the same requirements.
- **Review:** a multi-agent code review of both packages. I chose which findings
  to fix (test first) and listed the rest as limitations.
- **Features:** the job queue, seat holds and the ticket page, each with rules I
  set, such as the lock order and "seats come back exactly once".
- **Checks:** full test runs, coverage, lint, builds and browser click-throughs.

### Reflection

- Writing the rules down first (`CLAUDE.md`, short and exact requests) mattered
  most. Where I named the invariant, the tests checked it.
- Test-first commits gave me something to check: each failing test says what was
  meant before the code exists.
- Concurrency could not be taken on trust. The first naive version of booking
  sold 20 tickets for 5 seats; the parallel test showed it, and the row lock
  fixed it.
- The AI's work still needed review. A review of code it had written itself found
  real bugs, including a crash on a lost database connection and the server
  accepting the example JWT secret.
- It was fast enough that reading and verifying became the slow part, which is
  where my attention had to go.
