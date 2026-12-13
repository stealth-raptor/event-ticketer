import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../shared/validate.js';
import { authenticate } from '../auth/auth.middleware.js';
import type { TokenService } from '../auth/token.js';
import { parseEventId } from '../events/events.params.js';
import { bookSchema } from './bookings.schemas.js';
import { bookingNotFound, type BookingService } from './bookings.service.js';
import { holdNotFound, type HoldService } from './holds.service.js';

/** Mounted at /api, so authentication is per route and unknown paths stay 404. */
export function createBookingRouter(
  bookings: BookingService,
  holds: HoldService,
  tokens: TokenService,
): Router {
  const router = Router();
  const signedIn = authenticate(tokens);

  router.post('/events/:id/book', signedIn, async (req, res) => {
    const eventId = parseEventId(req.params.id);
    const { tickets } = validate(bookSchema, req.body);
    const booking = await bookings.book(req.user!.id, eventId, tickets);
    res.status(201).json({ booking });
  });

  router.post('/events/:id/hold', signedIn, async (req, res) => {
    const eventId = parseEventId(req.params.id);
    const { tickets } = validate(bookSchema, req.body);
    const { hold, created } = await holds.create(req.user!.id, eventId, tickets);
    // 200 when the caller already holds seats for this event.
    res.status(created ? 201 : 200).json({ hold });
  });

  router.get('/holds/me', signedIn, async (req, res) => {
    res.json({ holds: await holds.listActive(req.user!.id) });
  });

  const parseHoldId = (value: unknown) => {
    const id = z.uuid().safeParse(value);
    if (!id.success) throw holdNotFound();
    return id.data;
  };

  router.post('/holds/:id/confirm', signedIn, async (req, res) => {
    const booking = await holds.confirm(req.user!.id, parseHoldId(req.params.id));
    res.status(201).json({ booking });
  });

  router.post('/holds/:id/release', signedIn, async (req, res) => {
    await holds.release(req.user!.id, parseHoldId(req.params.id));
    res.status(204).end();
  });

  router.get('/bookings/me', signedIn, async (req, res) => {
    res.json({ bookings: await bookings.listForUser(req.user!.id) });
  });

  router.post('/bookings/:id/cancel', signedIn, async (req, res) => {
    const id = z.uuid().safeParse(req.params.id);
    if (!id.success) throw bookingNotFound();
    res.json({ booking: await bookings.cancel(req.user!.id, id.data) });
  });

  return router;
}
