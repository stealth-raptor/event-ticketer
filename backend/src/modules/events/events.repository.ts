import { and, asc, eq, gt, gte, ilike, lte, sql } from 'drizzle-orm';
import type { Database } from '../../db/client.js';
import { events, seatHolds } from '../../db/schema.js';
import { AppError } from '../../shared/app-error.js';
import type { Clock } from '../../shared/clock.js';
import { isForeignKeyViolation, isUniqueViolation } from '../../shared/db-errors.js';
import { MAX_TOTAL_SEATS } from './events.limits.js';

export type EventRecord = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;

export interface EventFilters {
  /** Exclusive: used for "upcoming". */
  startsAfter?: Date | undefined;
  /** Inclusive bounds. */
  from?: Date | undefined;
  to?: Date | undefined;
  minPriceCents?: number | undefined;
  maxPriceCents?: number | undefined;
  name?: string | undefined;
  venue?: string | undefined;
  category?: EventRecord['category'] | undefined;
}

/** An ILIKE pattern for "contains", with the user's wildcards made literal. */
const contains = (text: string) => `%${text.replace(/[\\%_]/g, '\\$&')}%`;

/** Runs a write, turning a clash on the event code into a 409. */
async function rejectTakenCode<T>(write: PromiseLike<T>): Promise<T> {
  try {
    return await write;
  } catch (error) {
    if (isUniqueViolation(error, 'events_event_code_unique')) {
      throw new AppError(409, 'EVENT_CODE_TAKEN', 'An event with this code already exists');
    }
    throw error;
  }
}

/** The only place that queries the events table for event management. */
export function createEventRepository(db: Database) {
  return {
    /**
     * Grows both seat counts in one statement, so parallel calls and bookings
     * cannot overwrite each other. Returns undefined, changing nothing, if the
     * event is missing, has started, or would exceed the cap.
     */
    async addSeats(id: string, seats: number, now: Date): Promise<EventRecord | undefined> {
      const [updated] = await db
        .update(events)
        .set({
          totalSeats: sql`${events.totalSeats} + ${seats}`,
          seatsAvailable: sql`${events.seatsAvailable} + ${seats}`,
          updatedAt: now,
        })
        .where(
          and(
            eq(events.id, id),
            gt(events.startsAt, now),
            lte(events.totalSeats, MAX_TOTAL_SEATS - seats),
          ),
        )
        .returning();
      return updated;
    },

    /** Returns false if there was no such event. */
    async delete(id: string, clock: Clock): Promise<boolean> {
      try {
        return await db.transaction(async (tx) => {
          // Holds are made under this lock, so none can appear after the check.
          const [event] = await tx
            .select({ id: events.id })
            .from(events)
            .where(eq(events.id, id))
            .for('update');
          if (!event) return false;

          const [held] = await tx
            .select({ id: seatHolds.id })
            .from(seatHolds)
            .where(
              and(
                eq(seatHolds.eventId, id),
                eq(seatHolds.status, 'active'),
                gt(seatHolds.expiresAt, clock.now()),
              ),
            )
            .limit(1);
          if (held) {
            throw new AppError(409, 'EVENT_HAS_HOLDS', 'Someone is booking seats for this event');
          }

          // For bookings the foreign key decides. Finished holds go with the event.
          await tx.delete(events).where(eq(events.id, id));
          return true;
        });
      } catch (error) {
        if (isForeignKeyViolation(error, 'bookings_event_id_events_id_fk')) {
          throw new AppError(
            409,
            'EVENT_HAS_BOOKINGS',
            'This event has bookings and cannot be deleted',
          );
        }
        throw error;
      }
    },

    /** Inserts events; for a code that exists, only the start time is replaced. */
    async upsertSchedule(rows: NewEvent[]): Promise<void> {
      await db
        .insert(events)
        .values(rows)
        .onConflictDoUpdate({
          target: events.eventCode,
          set: { startsAt: sql`excluded.starts_at`, updatedAt: sql`now()` },
        });
    },

    async findById(id: string): Promise<EventRecord | undefined> {
      const [event] = await db.select().from(events).where(eq(events.id, id));
      return event;
    },

    /** Changes nothing, and returns undefined, if the event has started by `now`. */
    async updateUpcoming(
      id: string,
      now: Date,
      changes: Partial<NewEvent>,
    ): Promise<EventRecord | undefined> {
      // The condition is part of the write, so nothing can change in between.
      const [updated] = await rejectTakenCode(
        db
          .update(events)
          .set({ ...changes, updatedAt: now })
          .where(and(eq(events.id, id), gt(events.startsAt, now)))
          .returning(),
      );
      return updated;
    },

    /** Events matching every given filter, soonest first. */
    async find(filters: EventFilters): Promise<EventRecord[]> {
      const { startsAfter, from, to, name, venue, category } = filters;
      const { minPriceCents, maxPriceCents } = filters;

      return db
        .select()
        .from(events)
        .where(
          // and() leaves out the filters that are undefined.
          and(
            startsAfter ? gt(events.startsAt, startsAfter) : undefined,
            from ? gte(events.startsAt, from) : undefined,
            to ? lte(events.startsAt, to) : undefined,
            minPriceCents !== undefined ? gte(events.priceCents, minPriceCents) : undefined,
            maxPriceCents !== undefined ? lte(events.priceCents, maxPriceCents) : undefined,
            name ? ilike(events.name, contains(name)) : undefined,
            venue ? ilike(events.venue, contains(venue)) : undefined,
            category ? eq(events.category, category) : undefined,
          ),
        )
        .orderBy(asc(events.startsAt), asc(events.id));
    },

    async create(event: NewEvent): Promise<EventRecord> {
      const [created] = await rejectTakenCode(db.insert(events).values(event).returning());
      return created!;
    },
  };
}

export type EventRepository = ReturnType<typeof createEventRepository>;
