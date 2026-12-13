# Requirements checklist

Taken from the Incubyte assessment brief. Tick an item only when it is built and verified.

## Platform

- [x] RESTful backend API (Node.js/TypeScript with Express)
- [x] Persistent database (not in-memory)
- [x] Users can register and log in
- [x] Token-based auth (JWT) on protected endpoints

## Endpoints

| Done | Method and path | Access | Purpose |
|------|-----------------|--------|---------|
| [x] | `POST /api/auth/register` | Public | Register |
| [x] | `POST /api/auth/login` | Public | Log in |
| [x] | `POST /api/events` | Admin | Add an event |
| [x] | `GET /api/events` | Logged in | List all upcoming events |
| [x] | `GET /api/events/search` | Logged in | Search by name, venue, category, date range or price range |
| [x] | `PUT /api/events/:id` | Admin | Update an event |
| [x] | `DELETE /api/events/:id` | Admin | Delete an event |
| [x] | `POST /api/events/:id/book` | Logged in | Book tickets, body `{ "tickets": 2 }` |
| [x] | `POST /api/events/:id/add-seats` | Admin | Add seats, body `{ "seats": 50 }` |
| [x] | `GET /api/bookings/me` | Logged in | The user's own bookings |
| [x] | `POST /api/bookings/:id/cancel` | Booking owner | Cancel a booking |

## Data

- [x] Event has: unique ID, event code, name, venue, category (`concert`, `conference`, `sports`, `theatre` or `other`), date and time, ticket price, seats available
- [x] Booking has: user, event, number of tickets, total price, booked-at date and time, status (`confirmed` or `cancelled`)

## Business rules

### Event code
- [x] Creating an event with an existing code is rejected with a clear error
- [x] Updating an event to an existing code is rejected with a clear error

### Booking
- [x] Ticket count is a whole number, at least 1
- [x] Ticket count does not exceed seats available
- [x] An invalid request returns a clear error and leaves seats unchanged
- [x] Past events cannot be booked
- [x] A successful booking decreases seats available by the ticket count
- [x] Every successful booking is stored as a booking record
- [x] Total price = ticket price at the time of booking × tickets

### Cancellation
- [x] Only the user who made the booking can cancel it
- [x] Only before the event starts
- [x] Booking is marked `cancelled`
- [x] Its tickets return to seats available
- [x] A booking cannot be cancelled twice

## Frontend (SPA)

- [x] Uses HTML5, CSS3, Tailwind and React
- [x] Registration form
- [x] Login form
- [x] Dashboard or homepage showing all upcoming events
- [x] Search and filter events
- [x] "Book" button on each event, with a choice of ticket count
- [x] "Book" disabled when the event is sold out or has started
- [x] "My Bookings" page listing the user's bookings
- [x] "Cancel" button only on bookings that can still be cancelled
- [x] Admin: add event
- [x] Admin: update event
- [x] Admin: delete event
- [x] Admin: add seats
- [x] Visually appealing, responsive, good user experience

## Process

- [ ] Tests written first, with a visible red-green-refactor history (especially backend)
- [ ] High test coverage with meaningful cases
- [ ] Clean, readable code following SOLID, with meaningful comments and clear names
- [ ] Frequent commits with descriptive messages
- [ ] AI co-author trailer on every commit where AI was used (two blank lines before it)
- [ ] New repository, not reused from an earlier Incubyte assessment
- [ ] First commit dated after the assessment was received
- [ ] No code copied from other repositories or developers

## Deliverables

- [ ] Public Git repository link, or a Git bundle
- [ ] README: clear explanation of the project
- [ ] README: local setup and run steps for backend and frontend
- [ ] README: screenshots of the final application
- [ ] README: "My AI Usage" section
  - [ ] Which AI tools were used
  - [ ] How they were used
  - [ ] Reflection on how AI affected the workflow
- [ ] Test report showing the test suite results
- [ ] `prompts/` folder with every AI session, exactly as exported (only credentials, personal information and local paths may be redacted)
- [ ] Optional: live deployment (Vercel, Netlify, Heroku or AWS)
- [ ] If submitting a bundle: everything committed, `git bundle create <your-full-name>.bundle --all`, then `git bundle verify`
- [ ] Ready to discuss AI usage in the interview

## Decisions

The brief does not settle these. All are agreed.

| # | Question | Decision |
|---|----------|----------|
| 1 | How does a user become an admin? | Seed script; register never accepts a role |
| 2 | Events are "Protected": must users log in to browse? | Yes |
| 3 | What happens when an event with bookings is deleted? | Rejected with a conflict error |
| 4 | Can `PUT` change seats available, or only `add-seats`? | Only `add-seats` |
| 5 | Is `PUT` a full replace or a partial update? | Full replace |
| 6 | May admins create or edit events dated in the past, or add seats to them? | No |
| 7 | Is category a fixed list or free text? | Fixed list: `concert`, `conference`, `sports`, `theatre`, `other` (the brief's four are only examples) |
| 8 | Is the event code case-sensitive? Any format? | Case-insensitive, stored uppercase, admin supplies it |
| 9 | Search: how do filters combine and match, and are past events included? | Filters are ANDed; text is partial and case-insensitive; ranges are inclusive. Upcoming only by default; an explicit past `from` date also shows past events |
| 10 | Does "started" include the exact start time? | Yes: `now >= startsAt` |
| 11 | Currency and price precision? Are free events allowed? | One currency, integer minor units, price 0 allowed |
| 12 | Register fields, password rules, token lifetime? | Name, email, password (min 8); 1 day |
| 13 | Cancelling someone else's booking: what response? Can admins cancel it? | 403 with a clear message; admins cannot cancel other people's bookings |
| 14 | Several bookings per user per event? Partial cancellation? | Several allowed; no partial cancellation |
| 15 | Which co-author email? | `noreply@anthropic.com` |
| 16 | The bundle upload link is missing from the brief. How to submit? | GitHub link |
