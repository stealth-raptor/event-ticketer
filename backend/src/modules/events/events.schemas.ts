import { z } from 'zod';
import { eventCategory } from '../../db/schema.js';
import { isStorableText, unstorableText } from '../../shared/text.js';
import { MAX_PRICE_CENTS, MAX_TOTAL_SEATS } from './events.limits.js';

const bodyRequired = 'A JSON body is required';

const text = z
  .string({ error: 'is required' })
  .trim()
  .min(1, 'is required')
  .max(200, 'is too long')
  .refine(isStorableText, unstorableText);

// The tolerance absorbs binary rounding: 19.99 * 100 is 1998.9999999999998.
const hasTwoDecimalsAtMost = (value: number) =>
  Math.abs(value * 100 - Math.round(value * 100)) < 1e-6;

const priceMessage = `must be a number from 0 to ${MAX_PRICE_CENTS / 100}`;
const price = z
  .number({ error: priceMessage })
  .min(0, priceMessage)
  .max(MAX_PRICE_CENTS / 100, priceMessage)
  .refine(hasTwoDecimalsAtMost, 'must have at most 2 decimal places');

const seatsMessage = `must be a whole number from 1 to ${MAX_TOTAL_SEATS}`;
const seatCount = z
  .number({ error: seatsMessage })
  .int(seatsMessage)
  .min(1, seatsMessage)
  .max(MAX_TOTAL_SEATS, seatsMessage);

const instant = z.iso
  .datetime({ offset: true, error: 'must be an ISO 8601 date and time with a time zone' })
  .transform((value) => new Date(value))
  // A time zone offset can push the UTC year past what the database accepts.
  .refine((date) => {
    const year = date.getUTCFullYear();
    return year >= 1 && year <= 9999;
  }, 'must be in the years 1 to 9999');

export const createEventSchema = z.object(
  {
    eventCode: text.toUpperCase(),
    name: text,
    venue: text,
    category: z.enum(eventCategory.enumValues, {
      error: `must be one of ${eventCategory.enumValues.join(', ')}`,
    }),
    startsAt: instant,
    price,
    seatsAvailable: seatCount,
  },
  { error: bodyRequired },
);

export type CreateEvent = z.infer<typeof createEventSchema>;

// A full replacement of everything except the seats.
// Sending them is an error, not ignored: a form loaded before some bookings
// must not believe it saved its seat counts.
const notEditable = z.never({ error: 'cannot be changed here; use add-seats' }).optional();

export const updateEventSchema = createEventSchema
  .omit({ seatsAvailable: true })
  .extend({ totalSeats: notEditable, seatsAvailable: notEditable });

export type UpdateEvent = z.infer<typeof updateEventSchema>;

export const eventIdSchema = z.uuid();

export const addSeatsSchema = z.object({ seats: seatCount }, { error: bodyRequired });

// HTML forms send empty fields, which mean "no filter".
const filter = <T extends z.ZodType>(schema: T) =>
  z.preprocess((value) => (value === '' ? undefined : value), schema.optional());

const textFilter = z
  .string({ error: 'must be given once' })
  .trim()
  .refine(isStorableText, unstorableText);

// Query strings are text, so digits are matched before converting.
const priceFilter = z
  .string({ error: 'must be given once' })
  .regex(/^\d+(\.\d{1,2})?$/, 'must be a positive number with at most 2 decimal places')
  .transform(Number);

export const searchSchema = z
  .object({
    name: filter(textFilter),
    venue: filter(textFilter),
    category: filter(createEventSchema.shape.category),
    from: filter(instant),
    to: filter(instant),
    minPrice: filter(priceFilter),
    maxPrice: filter(priceFilter),
  })
  .refine(({ from, to }) => !from || !to || from <= to, {
    path: ['from'],
    error: 'must not be after "to"',
  })
  .refine(
    ({ minPrice, maxPrice }) =>
      minPrice === undefined || maxPrice === undefined || minPrice <= maxPrice,
    { path: ['minPrice'], error: 'must not be above maxPrice' },
  );

export type SearchEvents = z.infer<typeof searchSchema>;
