import type { JobQueue } from '../../src/queue/job-queue.js';

/** For tests that are not about jobs: nothing is queued or run. */
export const noQueue: JobQueue = {
  start: async () => {},
  enqueue: async () => {},
  work: async () => {},
  enqueueExpiry: async () => {},
  workExpiry: async () => {},
  stop: async () => {},
};
