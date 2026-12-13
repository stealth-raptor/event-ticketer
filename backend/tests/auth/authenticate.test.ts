import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { authenticate, requireAdmin } from '../../src/modules/auth/auth.middleware.js';
import { createTokenService } from '../../src/modules/auth/token.js';
import { errorHandler } from '../../src/shared/errors.js';
import { fixedClock, now, testSecret } from '../support/test-app.js';

const tokens = createTokenService(testSecret, fixedClock);
const user = { id: '6f1c2b9e-3a0d-4c58-9b7e-1d2f3a4b5c6d', role: 'user' } as const;
const issuedAt = now.getTime() / 1000;
const oneDay = 24 * 60 * 60;

// A route that exists only here, to watch the middleware on its own.
const app = express();
app.get('/protected', authenticate(tokens), (req, res) => {
  res.json(req.user);
});
app.get('/admin', authenticate(tokens), requireAdmin, (_req, res) => {
  res.json({ ok: true });
});
// Misconfigured on purpose: the role check must fail closed on its own.
app.get('/admin-without-authenticate', requireAdmin, (_req, res) => {
  res.json({ ok: true });
});
app.use(errorHandler);

const get = (authorization?: string) => {
  const test = request(app).get('/protected');
  return authorization === undefined ? test : test.set('Authorization', authorization);
};

/** Signs any claims, to build tokens the app itself would never issue. */
const sign = (claims: object, secret = testSecret, algorithm: jwt.Algorithm = 'HS256') =>
  jwt.sign(claims, secret, { algorithm });

const claims = { sub: user.id, role: 'user', iat: issuedAt, exp: issuedAt + oneDay };

const claimsWithoutExpiry = { sub: claims.sub, role: claims.role, iat: claims.iat };

function tamperedToken(): string {
  const [header, , signature] = tokens.sign(user).split('.');
  const payload = Buffer.from(JSON.stringify({ ...claims, role: 'admin' })).toString('base64url');
  return `${header}.${payload}.${signature}`;
}

describe('authenticate', () => {
  it('lets a valid token through and exposes the user', async () => {
    const response = await get(`Bearer ${tokens.sign(user)}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual(user);
  });

  it('accepts a token in its last second', async () => {
    const response = await get(`Bearer ${sign({ ...claims, exp: issuedAt + 1 })}`);

    expect(response.status).toBe(200);
  });

  it.each<[string, () => string | undefined]>([
    ['no Authorization header', () => undefined],
    ['another scheme', () => `Basic ${tokens.sign(user)}`],
    ['no token after Bearer', () => 'Bearer '],
    ['text that is not a JWT', () => 'Bearer not-a-token'],
    ['an expired token', () => `Bearer ${sign({ ...claims, iat: issuedAt - oneDay, exp: issuedAt })}`],
    ['a token without an expiry', () => `Bearer ${sign(claimsWithoutExpiry)}`],
    ['a token older than a day', () => `Bearer ${sign({ ...claims, iat: issuedAt - oneDay - 1 })}`],
    ['a tampered payload', () => `Bearer ${tamperedToken()}`],
    ['another secret', () => `Bearer ${sign(claims, 'x'.repeat(40))}`],
    ['another algorithm', () => `Bearer ${sign(claims, testSecret, 'HS384')}`],
    ['an unsigned token', () => `Bearer ${sign(claims, '', 'none')}`],
    ['an unknown role', () => `Bearer ${sign({ ...claims, role: 'owner' })}`],
    ['no subject', () => `Bearer ${sign({ ...claims, sub: undefined })}`],
  ])('answers 401 for %s', async (_label, header) => {
    const response = await get(header());

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'UNAUTHENTICATED', message: 'Authentication required' },
    });
  });
});

describe('requireAdmin', () => {
  const as = (role: 'user' | 'admin') => `Bearer ${tokens.sign({ id: user.id, role })}`;

  it('lets an admin through', async () => {
    const response = await request(app).get('/admin').set('Authorization', as('admin'));

    expect(response.status).toBe(200);
  });

  it('answers 403 for a user who is not an admin', async () => {
    const response = await request(app).get('/admin').set('Authorization', as('user'));

    expect(response.status).toBe(403);
    expect(response.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'Admin access required' },
    });
  });

  it.each(['/admin', '/admin-without-authenticate'])(
    'answers 401 on %s without a token',
    async (path) => {
      const response = await request(app).get(path);

      expect(response.status).toBe(401);
    },
  );
});
