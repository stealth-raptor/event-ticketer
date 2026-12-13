# Event Ticket Booking System

## Seat holds

Reserving in the booking dialog holds the seats for 5 minutes; confirming turns
the hold into a booking. `POST /api/events/:id/book` still books in one step.

| Request | Does |
| --- | --- |
| `POST /api/events/:id/hold` | Holds seats (200 with the existing hold, if there is one) |
| `GET /api/holds/me` | Lists your unfinished holds |
| `POST /api/holds/:id/confirm` | Books at the held price |
| `POST /api/holds/:id/release` | Gives the seats back |

The database needs the new tables: `npm run db:migrate` in `backend/`.

## Known limitations

Found in a review of the code and not yet fixed.

**Booking and admin**

- A direct `POST /book` charges the price at the moment of booking. The dialog confirms a hold, at the price it showed when the seats were reserved.
- Nothing limits how many events one user can hold seats for at once.
- Add-seats and edit can succeed just after an event has started, if a booking was holding the event across the start time.
- If an admin closes a slow-saving event form and opens another, the first save finishing closes the second form.
- Saving an edit drops the seconds from the start time.
- Re-running the demo seed moves demo events that have started back into the future, bookings included.

**Accounts and input**

- Login and registration have no rate limit.
- A five-digit year in a date field makes Search or Save do nothing, with no message.
- A late "session expired" reply for an old token can log out a newer session.

**Tests**

- Nothing tests that a failed booking rolls back its seats.
- Nothing tests that logging out clears the previous user's cached data.
- The "price paid" test in My Bookings uses the same current and booked price.
- The "Filters" button on small screens has no test.
