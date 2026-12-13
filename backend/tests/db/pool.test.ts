import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPool } from '../../src/db/pool.js';

// A pool connects only on its first query, so these tests need no database.
const url = 'postgresql://user:hunter2@localhost:5432/tickets';

describe('createPool', () => {
  afterEach(() => vi.restoreAllMocks());

  it('allows at most 10 connections', () => {
    expect(createPool(url).options.max).toBe(10);
  });

  it('waits long enough for a Neon cold start, but not forever', () => {
    expect(createPool(url).options.connectionTimeoutMillis).toBe(15_000);
  });

  it('survives an idle connection being closed and logs only the reason', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const error = Object.assign(new Error('Connection terminated unexpectedly'), {
      client: { password: 'hunter2' },
    });

    // An "error" event without a listener would throw and crash the process.
    expect(() => createPool(url).emit('error', error)).not.toThrow();
    expect(log.mock.calls).toEqual([
      ['Idle database connection lost: Connection terminated unexpectedly'],
    ]);
  });

  it('survives losing a connection that a transaction is using', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const pool = createPool(url);
    const client = new EventEmitter();
    // The pool drops its own listener while a client is checked out.
    pool.emit('connect', client);

    expect(() => client.emit('error', new Error('Connection terminated'))).not.toThrow();
    expect(log.mock.calls).toEqual([['Database connection lost: Connection terminated']]);
  });
});
