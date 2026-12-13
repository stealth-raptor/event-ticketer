import { Router } from 'express';
import { validate } from '../../shared/validate.js';
import { authenticate, requireAdmin } from '../auth/auth.middleware.js';
import type { TokenService } from '../auth/token.js';
import { createEventSchema, searchSchema } from './events.schemas.js';
import type { EventService } from './events.service.js';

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

  return router;
}
