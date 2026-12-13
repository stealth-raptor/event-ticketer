import type { RequestHandler } from 'express';
import { AppError } from '../../shared/app-error.js';
import type { AuthUser, TokenService } from './token.js';

declare module 'express-serve-static-core' {
  interface Request {
    /** Set by authenticate(). */
    user?: AuthUser;
  }
}

const unauthenticated = () => new AppError(401, 'UNAUTHENTICATED', 'Authentication required');

/** Requires a valid "Authorization: Bearer <token>" header and sets req.user. */
export function authenticate(tokens: TokenService): RequestHandler {
  return (req, _res, next) => {
    const [scheme, token] = req.headers.authorization?.split(' ') ?? [];
    const user = scheme === 'Bearer' && token ? tokens.verify(token) : undefined;
    if (!user) throw unauthenticated();

    req.user = user;
    next();
  };
}
