import { eventIdSchema } from './events.schemas.js';
import { eventNotFound } from './events.service.js';

/** An id that cannot exist is simply not found, and never reaches the database. */
export function parseEventId(raw: unknown): string {
  const result = eventIdSchema.safeParse(raw);
  if (!result.success) throw eventNotFound();
  return result.data;
}
