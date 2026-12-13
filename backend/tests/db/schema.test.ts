// Plain SQL on purpose: these rules must hold however a row is written.
import { describe, expect, it } from 'vitest';
import { bookings } from '../../src/db/schema.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db, pool } = useTestDatabase();

// Postgres error codes.
const NOT_NULL = '23502';
const FOREIGN_KEY = '23503';
const UNIQUE = '23505';
const CHECK = '23514';
const BAD_ENUM_VALUE = '22P02';

type Row = Record<string, unknown>;

async function insert(table: string, row: Row): Promise<Row> {
  const columns = Object.keys(row);
  const placeholders = columns.map((_, index) => `$${index + 1}`);
  const { rows } = await pool.query<Row>(
    `insert into ${table} (${columns.join(', ')}) values (${placeholders.join(', ')}) returning *`,
    Object.values(row),
  );
  return rows[0]!;
}

const user = (overrides: Row = {}): Row => ({
  name: 'Ada',
  email: 'ada@example.com',
  password_hash: 'not-a-real-hash',
  ...overrides,
});

const event = (overrides: Row = {}): Row => ({
  event_code: 'ROCK-1',
  name: 'Rock Night',
  venue: 'Town Hall',
  category: 'concert',
  starts_at: '2030-01-01T19:00:00Z',
  price_cents: 2500,
  total_seats: 100,
  seats_available: 100,
  ...overrides,
});

/** Inserts a user and an event, then returns a booking row that links them. */
async function booking(overrides: Row = {}): Promise<Row> {
  const { id: userId } = await insert('users', user());
  const { id: eventId } = await insert('events', event());
  return {
    user_id: userId,
    event_id: eventId,
    tickets: 2,
    unit_price_cents: 2500,
    total_price_cents: 5000,
    status: 'confirmed',
    ...overrides,
  };
}

describe('users table', () => {
  it('fills in the id, role and creation time', async () => {
    const row = await insert('users', user());

    expect(row.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(row.role).toBe('user');
    expect(row.created_at).toBeInstanceOf(Date);
  });

  it('rejects a duplicate email', async () => {
    await insert('users', user());

    await expect(insert('users', user({ name: 'Other' }))).rejects.toMatchObject({
      code: UNIQUE,
      constraint: 'users_email_unique',
    });
  });

  it('rejects an unknown role', async () => {
    await expect(insert('users', user({ role: 'owner' }))).rejects.toMatchObject({
      code: BAD_ENUM_VALUE,
    });
  });

  it('requires a password hash', async () => {
    await expect(insert('users', user({ password_hash: null }))).rejects.toMatchObject({
      code: NOT_NULL,
    });
  });
});

describe('events table', () => {
  it('accepts a free, sold-out event and fills in its timestamps', async () => {
    const row = await insert('events', event({ price_cents: 0, seats_available: 0 }));

    expect(row.created_at).toBeInstanceOf(Date);
    expect(row.updated_at).toBeInstanceOf(Date);
  });

  it('accepts the category "other"', async () => {
    await expect(insert('events', event({ category: 'other' }))).resolves.toBeDefined();
  });

  it('rejects an unknown category', async () => {
    await expect(insert('events', event({ category: 'opera' }))).rejects.toMatchObject({
      code: BAD_ENUM_VALUE,
    });
  });

  it('rejects a duplicate event code', async () => {
    await insert('events', event());

    await expect(insert('events', event({ name: 'Other' }))).rejects.toMatchObject({
      code: UNIQUE,
      constraint: 'events_event_code_unique',
    });
  });

  it.each([
    ['seats available below 0', { seats_available: -1 }, 'events_seats_available_range'],
    ['more seats available than total', { seats_available: 101 }, 'events_seats_available_range'],
    ['a negative price', { price_cents: -1 }, 'events_price_not_negative'],
  ])('rejects %s', async (_label, overrides, constraint) => {
    await expect(insert('events', event(overrides))).rejects.toMatchObject({
      code: CHECK,
      constraint,
    });
  });
});

describe('bookings table', () => {
  it('accepts a booking and records when it was made', async () => {
    const row = await insert('bookings', await booking());

    expect(row.booked_at).toBeInstanceOf(Date);
    expect(row.cancelled_at).toBeNull();
  });

  // Every seat of the dearest event in one booking: 100,000 x 100,000,000 cents.
  it('stores a total far beyond the int4 range', async () => {
    const row = await insert('bookings', await booking({ total_price_cents: 10_000_000_000_000 }));

    // node-postgres returns bigint as text in raw queries.
    expect(row.total_price_cents).toBe('10000000000000');
    const [stored] = await db.select().from(bookings);
    expect(stored!.totalPriceCents).toBe(10_000_000_000_000);
  });

  it('rejects 0 tickets', async () => {
    await expect(insert('bookings', await booking({ tickets: 0 }))).rejects.toMatchObject({
      code: CHECK,
      constraint: 'bookings_tickets_positive',
    });
  });

  it('rejects an unknown status', async () => {
    await expect(insert('bookings', await booking({ status: 'pending' }))).rejects.toMatchObject({
      code: BAD_ENUM_VALUE,
    });
  });

  it.each(['user_id', 'event_id'])('rejects a %s that matches no row', async (column) => {
    const row = await booking({ [column]: '00000000-0000-0000-0000-000000000000' });

    await expect(insert('bookings', row)).rejects.toMatchObject({ code: FOREIGN_KEY });
  });

  it('blocks deleting an event that has bookings, and keeps the booking', async () => {
    const row = await insert('bookings', await booking());

    await expect(
      pool.query('delete from events where id = $1', [row.event_id]),
    ).rejects.toMatchObject({ code: FOREIGN_KEY });

    const { rowCount } = await pool.query('select 1 from bookings');
    expect(rowCount).toBe(1);
  });

  it('has an index on each foreign key', async () => {
    const { rows } = await pool.query<{ indexdef: string }>(
      "select indexdef from pg_indexes where schemaname = 'public' and tablename = 'bookings'",
    );
    const definitions = rows.map((row) => row.indexdef).join('\n');

    expect(definitions).toContain('(user_id)');
    expect(definitions).toContain('(event_id)');
  });
});
