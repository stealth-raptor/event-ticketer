import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildTestApp } from './support/test-app.js';

// The parser runs before routing, so any path shows its behaviour.
function postJson(body: string) {
  return request(buildTestApp())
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

  it.each([
    ['an unsupported charset', { 'Content-Type': 'application/json; charset=latin1' }],
    ['an unsupported content encoding', { 'Content-Encoding': 'compress' }],
  ])('answers %s with 415', async (_label, headers) => {
    const response = await postJson('{}').set(headers);

    expect(response.status).toBe(415);
    expect(response.body).toEqual({
      error: { code: 'UNSUPPORTED_MEDIA_TYPE', message: 'Unsupported charset or encoding' },
    });
    expect(console.error).not.toHaveBeenCalled();
  });
});
