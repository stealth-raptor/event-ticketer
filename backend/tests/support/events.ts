import { createTokenService } from '../../src/modules/auth/token.js';
import { fixedClock, testSecret } from './test-app.js';

const tokens = createTokenService(testSecret, fixedClock);
const id = '6f1c2b9e-3a0d-4c58-9b7e-1d2f3a4b5c6d';

// Events need no user row, so a signed token is enough.
export const asAdmin = { Authorization: `Bearer ${tokens.sign({ id, role: 'admin' })}` };
export const asUser = { Authorization: `Bearer ${tokens.sign({ id, role: 'user' })}` };

/** A valid create body. The test clock reads 2026-01-01T12:00:00Z. */
export const rockNight = {
  eventCode: 'ROCK-1',
  name: 'Rock Night',
  venue: 'Town Hall',
  category: 'concert',
  startsAt: '2026-06-01T19:00:00.000Z',
  price: 49.99,
  seatsAvailable: 100,
};
