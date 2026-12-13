import { and, eq } from 'drizzle-orm';
import { expect } from 'vitest';
import type { Database } from '../../src/db/client.js';
import { bookings, events, seatHolds } from '../../src/db/schema.js';

const sum = (rows: { tickets: number }[]) => rows.reduce((total, row) => total + row.tickets, 0);

/** Every seat is free, sold or held, and only one of those. */
export async function expectSeatsToAddUp(db: Database, eventId: string) {
  const [event] = await db.select().from(events).where(eq(events.id, eventId));
  const sold = await db
    .select()
    .from(bookings)
    .where(and(eq(bookings.eventId, eventId), eq(bookings.status, 'confirmed')));
  const held = await db
    .select()
    .from(seatHolds)
    .where(and(eq(seatHolds.eventId, eventId), eq(seatHolds.status, 'active')));

  expect(event!.seatsAvailable).toBeGreaterThanOrEqual(0);
  expect(event!.seatsAvailable + sum(sold) + sum(held)).toBe(event!.totalSeats);
  return { available: event!.seatsAvailable, sold: sum(sold), held: sum(held) };
}
