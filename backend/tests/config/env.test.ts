import { describe, expect, it } from 'vitest';
import { parseEnv } from '../../src/config/env.js';

const validEnv = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/tickets',
  JWT_SECRET: 'test-secret-that-is-at-least-32-characters',
  PORT: '4000',
};

describe('parseEnv', () => {
  it('returns the configuration with PORT as a number', () => {
    expect(parseEnv(validEnv)).toEqual({ ...validEnv, PORT: 4000 });
  });

  it('defaults PORT to 3000 when it is not set', () => {
    expect(parseEnv({ ...validEnv, PORT: undefined }).PORT).toBe(3000);
  });

  it.each(['DATABASE_URL', 'JWT_SECRET'])('names %s when it is missing', (name) => {
    expect(() => parseEnv({ ...validEnv, [name]: undefined })).toThrow(
      new RegExp(`Invalid environment.*${name}`, 's'),
    );
  });

  it.each([
    ['DATABASE_URL', 'mysql://user:hunter2@localhost/tickets'],
    ['JWT_SECRET', 'too-short-secret'],
    ['PORT', 'not-a-port'],
    ['PORT', '70000'],
  ])('rejects an invalid %s without printing its value', (name, value) => {
    const parse = () => parseEnv({ ...validEnv, [name]: value });

    expect(parse).toThrow(new RegExp(`Invalid environment.*${name}`, 's'));
    expect(parse).not.toThrow(new RegExp(value));
  });
});
