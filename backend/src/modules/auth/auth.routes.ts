import { Router } from 'express';
import { validate } from '../../shared/validate.js';
import { registerSchema } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export function createAuthRouter(auth: AuthService): Router {
  const router = Router();

  router.post('/register', async (req, res) => {
    res.status(201).json(await auth.register(validate(registerSchema, req.body)));
  });

  return router;
}
