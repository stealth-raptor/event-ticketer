import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp, now, testSecret } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db } = useTestDatabase();
const app = buildTestApp({ db });

const ada = { name: 'Ada', email: 'ada@example.com', password: 'correct horse' };
const login = (body: object) => request(app).post('/api/auth/login').send(body);

describe('POST /api/auth/login', () => {
  afterEach(() => vi.restoreAllMocks());

  // Runs after the tables are cleared.
  beforeEach(async () => {
    await request(app).post('/api/auth/register').send(ada).expect(201);
  });

  it('returns 200 with the user and a token', async () => {
    const response = await login({ email: ada.email, password: ada.password });

    expect(response.status).toBe(200);
    expect(response.body.user).toEqual({
      id: expect.any(String),
      name: 'Ada',
      email: ada.email,
      role: 'user',
    });
    const payload = jwt.verify(response.body.token, testSecret, {
      clockTimestamp: now.getTime() / 1000,
    });
    expect(payload).toMatchObject({ sub: response.body.user.id, role: 'user' });
  });

  it('accepts the email in any letter case, with spaces around it', async () => {
    const response = await login({ email: ' ADA@Example.com ', password: ada.password });

    expect(response.status).toBe(200);
  });

  it.each([
    ['a wrong password', { email: ada.email, password: 'wrong horse!' }],
    ['an unknown email', { email: 'bob@example.com', password: ada.password }],
  ])('returns the same 401 for %s', async (_label, body) => {
    const response = await login(body);

    expect(response.status).toBe(401);
    expect(response.body).toEqual({
      error: { code: 'INVALID_CREDENTIALS', message: 'Invalid email or password' },
    });
  });

  it.each([
    ['no email', { password: 'correct horse' }],
    ['no password', { email: 'ada@example.com' }],
    ['a password over 72 bytes', { email: 'ada@example.com', password: 'x'.repeat(73) }],
  ])('returns 400 for %s', async (_label, body) => {
    const response = await login(body);

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });

  // Without this, an unknown email would answer measurably faster.
  it('does a password comparison of the same cost for an unknown email', async () => {
    const compare = vi.spyOn(bcrypt, 'compare');

    await login({ email: 'bob@example.com', password: ada.password });

    expect(compare).toHaveBeenCalledTimes(1);
    const [given, hash] = compare.mock.calls[0]!;
    expect(given).toBe(ada.password);
    // A real comparison, not one that returns early on a malformed hash.
    expect(hash).toMatch(/^\$2b\$12\$[./A-Za-z0-9]{53}$/);
  });
});
