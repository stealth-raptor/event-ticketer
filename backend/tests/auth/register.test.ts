import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { buildTestApp, now, testSecret } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db, pool } = useTestDatabase();
const app = buildTestApp({ db });

const ada = { name: 'Ada', email: 'ada@example.com', password: 'correct horse' };
const register = (body: object) => request(app).post('/api/auth/register').send(body);

describe('POST /api/auth/register', () => {
  it('creates the user and returns 201 with the user and a token', async () => {
    const response = await register(ada);

    expect(response.status).toBe(201);
    expect(response.body).toEqual({
      user: { id: expect.any(String), name: 'Ada', email: ada.email, role: 'user' },
      token: expect.any(String),
    });
  });

  it('stores a bcrypt hash, never the password', async () => {
    await register(ada);

    const { rows } = await pool.query('select password_hash from users');
    expect(rows[0].password_hash).toMatch(/^\$2b\$12\$/);
    await expect(bcrypt.compare(ada.password, rows[0].password_hash)).resolves.toBe(true);
  });

  it('signs an HS256 token for the user that lasts one day', async () => {
    const { body } = await register(ada);

    const issuedAt = now.getTime() / 1000;
    const { header, payload } = jwt.verify(body.token, testSecret, {
      clockTimestamp: issuedAt,
      complete: true,
    });
    expect(header.alg).toBe('HS256');
    expect(payload).toEqual({
      sub: body.user.id,
      role: 'user',
      iat: issuedAt,
      exp: issuedAt + 24 * 60 * 60,
    });
  });

  it('ignores a role sent in the body', async () => {
    const response = await register({ ...ada, role: 'admin' });

    expect(response.body.user.role).toBe('user');
    const { rows } = await pool.query('select role from users');
    expect(rows).toEqual([{ role: 'user' }]);
  });
});

describe('POST /api/auth/register validation', () => {
  it.each([
    ['a missing name', { name: undefined }, 'name'],
    ['a blank name', { name: '   ' }, 'name'],
    ['a malformed email', { email: 'not-an-email' }, 'email'],
    ['a short password', { password: '1234567' }, 'password'],
    // bcrypt silently ignores everything after 72 bytes.
    ['a password over 72 bytes', { password: 'é'.repeat(37) }, 'password'],
    ['a password that is not text', { password: 12345678 }, 'password'],
  ])('rejects %s with 400', async (_label, overrides, field) => {
    const response = await register({ ...ada, ...overrides });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(response.body.error.message).toContain(field);
    const { rowCount } = await pool.query('select 1 from users');
    expect(rowCount).toBe(0);
  });

  it('rejects a request without a body with 400', async () => {
    const response = await request(app).post('/api/auth/register');

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('POST /api/auth/register email normalisation', () => {
  it('trims and lowercases the email before storing it', async () => {
    const response = await register({ ...ada, email: '  Ada@Example.COM ' });

    expect(response.status).toBe(201);
    expect(response.body.user.email).toBe('ada@example.com');
    const { rows } = await pool.query('select email from users');
    expect(rows).toEqual([{ email: 'ada@example.com' }]);
  });
});

describe('POST /api/auth/register with a taken email', () => {
  const taken = {
    error: { code: 'EMAIL_TAKEN', message: 'An account with this email already exists' },
  };

  it('returns 409, also when only the letter case differs', async () => {
    await register(ada);

    const response = await register({ ...ada, email: 'ADA@example.com' });

    expect(response.status).toBe(409);
    expect(response.body).toEqual(taken);
  });

  it('lets exactly one of two concurrent registrations succeed', async () => {
    const responses = await Promise.all([register(ada), register(ada)]);

    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const { rowCount } = await pool.query('select 1 from users');
    expect(rowCount).toBe(1);
  });
});
