import { format } from 'node:util';
import { DrizzleQueryError } from 'drizzle-orm';
import express, { type Response } from 'express';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { errorHandler } from '../../src/shared/errors.js';

const fixedClock = { now: () => new Date('2026-01-01T00:00:00Z') };
const email = 'ada@example.com';
const passwordHash = '$2b$12$abcdefghijklmnopqrstuv';

/** A duplicate-key failure as Drizzle and Postgres report it: values are everywhere. */
function duplicateEmailError(): Error {
  const cause = Object.assign(new Error(`duplicate key value (${email})`), {
    code: '23505',
    constraint: 'users_email_unique',
    table: 'users',
    detail: `Key (email)=(${email}) already exists.`,
  });
  // The second value imitates a stack frame, to defeat naive line filtering.
  const params = [email, passwordHash, `\n    at ${email}`];
  return new DrizzleQueryError('insert into "users" values ($1, $2, $3)', params, cause);
}

describe('logging of unexpected errors', () => {
  let logged: () => string;

  beforeEach(() => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    logged = () => log.mock.calls.map((call) => format(...call)).join('\n');
  });

  afterEach(() => vi.restoreAllMocks());

  async function failHealthCheckWith(error: unknown) {
    vi.spyOn(express.response, 'json').mockImplementationOnce(() => {
      throw error;
    });
    await request(createApp({ clock: fixedClock })).get('/api/health?token=query-secret');
  }

  it('records the request, the database error code and where it was thrown', async () => {
    await failHealthCheckWith(duplicateEmailError());

    for (const expected of ['GET /api/health', 'DrizzleQueryError', '23505', 'users_email_unique']) {
      expect(logged()).toContain(expected);
    }
    expect(logged()).toMatch(/at .*error-logging\.test\.ts:\d+/);
  });

  it('never records query params, error messages or the query string', async () => {
    await failHealthCheckWith(duplicateEmailError());

    expect(logged()).not.toBe('');
    for (const secret of [email, passwordHash, 'query-secret']) {
      expect(logged()).not.toContain(secret);
    }
  });

  it('copes with a thrown value that is not an Error', async () => {
    await failHealthCheckWith(`failed for ${email}`);

    expect(logged()).toContain('GET /api/health');
    expect(logged()).not.toContain(email);
  });

  it('closes a half-sent response without handing the error to Express', () => {
    // Express's own final handler would print the full message and stack.
    const res = { headersSent: true, destroy: vi.fn() };
    const next = vi.fn();
    const req = { method: 'GET', path: '/api/health' } as express.Request;

    errorHandler(duplicateEmailError(), req, res as unknown as Response, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.destroy).toHaveBeenCalled();
    expect(logged()).not.toContain(email);
  });
});
