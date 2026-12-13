import { Router } from 'express';
import { validate } from '../../shared/validate.js';
import { authenticate, requireAdmin } from '../auth/auth.middleware.js';
import type { TokenService } from '../auth/token.js';
import {
  addSeatsSchema,
  createEventSchema,
  eventIdSchema,
  searchSchema,
  updateEventSchema,
} from './events.schemas.js';
import { eventNotFound, type EventService } from './events.service.js';

/** An id that cannot exist is simply not found, and never reaches the database. */
function eventId(raw: unknown): string {
  const result = eventIdSchema.safeParse(raw);
  if (!result.success) throw eventNotFound();
  return result.data;
}

export function createEventRouter(events: EventService, tokens: TokenService): Router {
  const router = Router();
  router.use(authenticate(tokens));

  router.get('/', async (_req, res) => {
    res.json({ events: await events.listUpcoming() });
  });

  router.get('/search', async (req, res) => {
    res.json({ events: await events.search(validate(searchSchema, req.query)) });
  });

  router.post('/', requireAdmin, async (req, res) => {
    const event = await events.create(validate(createEventSchema, req.body));
    res.status(201).json({ event });
  });

  router.put('/:id', requireAdmin, async (req, res) => {
    const id = eventId(req.params.id);
    const event = await events.update(id, validate(updateEventSchema, req.body));
    res.json({ event });
  });

  router.post('/:id/add-seats', requireAdmin, async (req, res) => {
    const id = eventId(req.params.id);
    const { seats } = validate(addSeatsSchema, req.body);
    res.json({ event: await events.addSeats(id, seats) });
  });

  router.delete('/:id', requireAdmin, async (req, res) => {
    await events.delete(eventId(req.params.id));
    res.status(204).end();
  });

  return router;
}
