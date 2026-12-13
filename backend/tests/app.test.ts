import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';

const fixedClock = { now: () => new Date('2026-01-01T00:00:00Z') };

describe('GET /api/health', () => {
  it('returns 200', async () => {
    const response = await request(createApp({ clock: fixedClock })).get('/api/health');

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ok' });
  });
});

describe('unknown routes', () => {
  it.each(['get', 'post'] as const)('returns a JSON 404 for %s', async (method) => {
    const response = await request(createApp({ clock: fixedClock }))[method]('/api/nope');

    expect(response.status).toBe(404);
    expect(response.body).toEqual({ error: { code: 'NOT_FOUND', message: 'Route not found' } });
  });
});
