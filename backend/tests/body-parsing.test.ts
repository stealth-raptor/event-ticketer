import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';

const fixedClock = { now: () => new Date('2026-01-01T00:00:00Z') };

// The parser runs before routing, so any path shows its behaviour.
function postJson(body: string) {
  return request(createApp({ clock: fixedClock }))
    .post('/api/anything')
    .set('Content-Type', 'application/json')
    .send(body);
}

describe('JSON request bodies', () => {
  beforeEach(() => vi.spyOn(console, 'error').mockImplementation(() => {}));
  afterEach(() => vi.restoreAllMocks());

  it('answers malformed JSON with 400', async () => {
    const response = await postJson('{"password": "hunter2",');

    expect(response.status).toBe(400);
    expect(response.body).toEqual({
      error: { code: 'INVALID_JSON', message: 'Request body is not valid JSON' },
    });
  });

  it('answers a body over the size limit with 413', async () => {
    const response = await postJson(JSON.stringify({ name: 'x'.repeat(200_000) }));

    expect(response.status).toBe(413);
    expect(response.body).toEqual({
      error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' },
    });
  });

  it('does not log these client mistakes as server errors', async () => {
    await postJson('{"password": "hunter2",');

    expect(console.error).not.toHaveBeenCalled();
  });
});
