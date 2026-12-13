import { z } from 'zod';
import { eventCategory } from '../../db/schema.js';

export const createEventSchema = z.object({
  eventCode: z.string().trim().toUpperCase(),
  name: z.string(),
  venue: z.string(),
  category: z.enum(eventCategory.enumValues),
  startsAt: z.iso.datetime({ offset: true }).transform((value) => new Date(value)),
  price: z.number(),
  totalSeats: z.number(),
});

export type CreateEvent = z.infer<typeof createEventSchema>;
