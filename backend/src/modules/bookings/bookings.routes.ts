import { Router } from 'express';
import { validate } from '../../shared/validate.js';
import { authenticate } from '../auth/auth.middleware.js';
import type { TokenService } from '../auth/token.js';
import { parseEventId } from '../events/events.params.js';
import { bookSchema } from './bookings.schemas.js';
import type { BookingService } from './bookings.service.js';

/** Mounted at /api, so authentication is per route and unknown paths stay 404. */
export function createBookingRouter(bookings: BookingService, tokens: TokenService): Router {
  const router = Router();
  const signedIn = authenticate(tokens);

  router.post('/events/:id/book', signedIn, async (req, res) => {
    const eventId = parseEventId(req.params.id);
    const { tickets } = validate(bookSchema, req.body);
    const booking = await bookings.book(req.user!.id, eventId, tickets);
    res.status(201).json({ booking });
  });

  router.get('/bookings/me', signedIn, async (req, res) => {
    res.json({ bookings: await bookings.listForUser(req.user!.id) });
  });

  return router;
}
