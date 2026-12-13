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
