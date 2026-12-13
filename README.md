# Event Ticket Booking System

## Known limitations

Found in a review of the code and not yet fixed.

**Booking and admin**

- The price charged is the price at the moment of booking. If an admin changes it while the booking dialog is open, the total shown there is out of date.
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
