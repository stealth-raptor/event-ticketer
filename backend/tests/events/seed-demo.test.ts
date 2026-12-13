import { describe, expect, it } from 'vitest';
import { events } from '../../src/db/schema.js';
import { createEventRepository } from '../../src/modules/events/events.repository.js';
import { seedDemoEvents } from '../../src/modules/events/seed-demo.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db } = useTestDatabase();
const repository = createEventRepository(db);
const now = new Date('2026-01-01T12:00:00Z');
const hour = 60 * 60 * 1000;

const stored = () => db.select().from(events);

describe('seedDemoEvents', () => {
  it('adds 12 upcoming Indian events, one sold out and one starting soon', async () => {
    await seedDemoEvents(repository, now);

    const rows = await stored();
    expect(rows).toHaveLength(12);
    expect(rows.filter((row) => row.seatsAvailable === 0)).toHaveLength(1);
    expect(rows.filter((row) => row.startsAt.getTime() - now.getTime() < hour)).toHaveLength(1);
    expect(rows.every((row) => row.startsAt > now)).toBe(true);
    expect(rows.every((row) => row.eventCode.startsWith('DEMO-'))).toBe(true);
    expect(new Set(rows.map((row) => row.category)).size).toBe(5);
  });

  it('can be run again: dates move forward, sold seats stay sold', async () => {
    await seedDemoEvents(repository, now);
    await db.update(events).set({ seatsAvailable: 1 });
    const later = new Date(now.getTime() + 24 * hour);

    await seedDemoEvents(repository, later);

    const rows = await stored();
    expect(rows).toHaveLength(12);
    expect(rows.every((row) => row.startsAt > later)).toBe(true);
    expect(rows.every((row) => row.seatsAvailable === 1)).toBe(true);
  });
});
