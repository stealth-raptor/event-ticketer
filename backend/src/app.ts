import express, { type Express } from 'express';
import type { Clock } from './shared/clock.js';
import { notFoundHandler } from './shared/errors.js';

export interface AppDependencies {
  clock: Clock;
}

/** Builds the HTTP application from its dependencies, without listening. */
export function createApp(_deps: AppDependencies): Express {
  const app = express();

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use(notFoundHandler);

  return app;
}
