# Booking concurrency

## The race

Booking reads the seats, checks them, then writes the new count. Without a lock,
parallel requests all read the same number and all pass the check. Our first
version did this: 20 requests for 5 seats gave **20 bookings**, with 2 seats
still showing as available.

## The fix: lock the event row

Each booking runs in a transaction that starts with `SELECT ... FOR UPDATE` on
the event. A second request waits there until the first commits, then reads the
new seat count. The clock is also read after the lock, because the event may
start while a request is waiting.

## Lock order

Every transaction that needs both rows locks the **event first, then the
booking**. If one path took them the other way round, two transactions could each
hold what the other needs, and Postgres would abort one as a deadlock.

Cancel reads the booking once without a lock to find its event and owner (neither
ever changes), locks the event, locks the booking, then checks the status. That
is what stops a double cancel returning seats twice.

## Seat holds

A hold takes seats from the event at once, so `seatsAvailable` never includes
them: total seats = available + confirmed tickets + active holds.

Confirm, release and expire all lock the **event, then the hold**, and read the
hold's status and the clock only after both locks. Whichever gets there first
changes the status, so the others find it finished and the seats come back once.
Confirm compares the expiry time itself, because the expiry job may run late. A
job that runs early queues itself again.

Making a hold and deleting an event take the same event lock, so two requests
cannot give one user two holds, and an event with held seats cannot be removed.

`add-seats` needs no explicit lock: it is a single relative `UPDATE`, which waits
for the row lock by itself.

## The alternative: a conditional UPDATE

```sql
UPDATE events SET seats_available = seats_available - $n
WHERE id = $id AND seats_available >= $n AND starts_at > $now
RETURNING price_cents;
```

One statement does the check and the write, so it holds the lock more briefly and
needs fewer round trips. The costs: when no row matches, a second query is needed
to say why (unknown, started or sold out), and `$now` is taken before any wait for
the lock. We chose the explicit lock because the rules read in order in the
service. If one popular event became a bottleneck, this is the next step.

`CHECK (seats_available BETWEEN 0 AND total_seats)` backs up both approaches.
