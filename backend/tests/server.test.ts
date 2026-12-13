import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const backendRoot = fileURLToPath(new URL('..', import.meta.url));

// Runs the real entry point. No .env file is loaded, only the variables given here.
function startServer(env: Record<string, string>) {
  return spawnSync(process.execPath, ['--import', 'tsx', 'src/server.ts'], {
    cwd: backendRoot,
    env,
    encoding: 'utf8',
    timeout: 20_000,
  });
}

// Starting a real Node process can take longer than Vitest's 5s default.
describe('server startup', { timeout: 30_000 }, () => {
  it('exits with a one-line message naming the bad variable, without its value', () => {
    const result = startServer({
      DATABASE_URL: 'postgresql://user:hunter2@localhost:5432/tickets',
    });

    expect(result.status).toBe(1);
    expect(result.stderr.trim()).toBe('Invalid environment: JWT_SECRET is required');
    expect(result.stdout).toBe('');
  });
});
