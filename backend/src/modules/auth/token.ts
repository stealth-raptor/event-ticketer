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

    /** Returns the user in a token, or undefined if the token cannot be trusted. */
    verify(token: string): AuthUser | undefined {
      let claims;
      try {
        claims = jwt.verify(token, secret, {
          // Pinned: the token's header must not choose how it is checked.
          algorithms: ['HS256'],
          clockTimestamp: nowSeconds(),
          maxAge: ONE_DAY_SECONDS,
        });
      } catch (error) {
        if (error instanceof jwt.JsonWebTokenError) return undefined;
        throw error;
      }

      if (typeof claims === 'string' || claims.exp === undefined) return undefined;
      const { sub, role } = claims;
      if (!sub || (role !== 'user' && role !== 'admin')) return undefined;
      return { id: sub, role };
    },
  };
}

export type TokenService = ReturnType<typeof createTokenService>;
