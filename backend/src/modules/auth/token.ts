import jwt from 'jsonwebtoken';
import type { Clock } from '../../shared/clock.js';

export interface AuthUser {
  id: string;
  role: 'user' | 'admin';
}

const ONE_DAY_SECONDS = 24 * 60 * 60;

/** Signs access tokens. Time comes from the injected clock. */
export function createTokenService(secret: string, clock: Clock) {
  const nowSeconds = () => Math.floor(clock.now().getTime() / 1000);

  return {
    sign({ id, role }: AuthUser): string {
      return jwt.sign({ sub: id, role, iat: nowSeconds() }, secret, {
        algorithm: 'HS256',
        expiresIn: ONE_DAY_SECONDS,
      });
    },
  };
}

export type TokenService = ReturnType<typeof createTokenService>;
