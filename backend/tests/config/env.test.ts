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
});
