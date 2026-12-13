import { sql } from 'drizzle-orm';
import {
  bigint,
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from 'drizzle-orm/pg-core';

export const userRole = pgEnum('user_role', ['user', 'admin']);
export const eventCategory = pgEnum('event_category', [
  'concert',
  'conference',
  'sports',
  'theatre',
  'other',
]);
export const bookingStatus = pgEnum('booking_status', ['confirmed', 'cancelled']);

export const notificationType = pgEnum('notification_type', [
  'booking_confirmed',
  'booking_cancelled',
]);

export const holdStatus = pgEnum('hold_status', ['active', 'confirmed', 'released', 'expired']);

// All times are stored with a time zone; all money is in integer minor units.
const instant = (name: string) => timestamp(name, { withTimezone: true });

export const users = pgTable('users', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  role: userRole('role').notNull().default('user'),
  createdAt: instant('created_at').notNull().defaultNow(),
});

export const events = pgTable(
  'events',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    eventCode: text('event_code').notNull().unique(),
    name: text('name').notNull(),
    venue: text('venue').notNull(),
    category: eventCategory('category').notNull(),
    startsAt: instant('starts_at').notNull(),
    priceCents: integer('price_cents').notNull(),
    totalSeats: integer('total_seats').notNull(),
    seatsAvailable: integer('seats_available').notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
    updatedAt: instant('updated_at').notNull().defaultNow(),
  },
  (table) => [
    check(
      'events_seats_available_range',
      sql`${table.seatsAvailable} between 0 and ${table.totalSeats}`,
    ),
    check('events_price_not_negative', sql`${table.priceCents} >= 0`),
  ],
);

export const bookings = pgTable(
  'bookings',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    // No cascade: booking records must outlive attempts to delete their event.
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id),
    tickets: integer('tickets').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    // One booking can take every seat, so the total can pass the int4 range. The
    // caps in events.limits.ts keep it well inside a JavaScript safe integer.
    totalPriceCents: bigint('total_price_cents', { mode: 'number' }).notNull(),
    status: bookingStatus('status').notNull().default('confirmed'),
    bookedAt: instant('booked_at').notNull().defaultNow(),
    cancelledAt: instant('cancelled_at'),
  },
  (table) => [
    check('bookings_tickets_positive', sql`${table.tickets} >= 1`),
    index('bookings_user_id_idx').on(table.userId),
    index('bookings_event_id_idx').on(table.eventId),
  ],
);

export const notifications = pgTable(
  'notifications',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    bookingId: uuid('booking_id')
      .notNull()
      .references(() => bookings.id),
    type: notificationType('type').notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
  },
  // A retried or repeated job must not notify twice.
  (table) => [unique().on(table.bookingId, table.type)],
);

/** Seats set aside while a user decides. Only "active" holds still own theirs. */
export const seatHolds = pgTable(
  'seat_holds',
  {
    id: uuid('id').primaryKey().defaultRandom(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id),
    // Deleting an event is refused while a hold is live; finished ones go with it.
    eventId: uuid('event_id')
      .notNull()
      .references(() => events.id, { onDelete: 'cascade' }),
    tickets: integer('tickets').notNull(),
    unitPriceCents: integer('unit_price_cents').notNull(),
    status: holdStatus('status').notNull().default('active'),
    expiresAt: instant('expires_at').notNull(),
    createdAt: instant('created_at').notNull().defaultNow(),
  },
  (table) => [
    check('seat_holds_tickets_positive', sql`${table.tickets} >= 1`),
    index('seat_holds_event_id_idx').on(table.eventId),
  ],
);
