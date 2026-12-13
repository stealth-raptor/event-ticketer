import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { describe, expect, inject, it } from 'vitest';
import { createUserRepository } from '../../src/modules/auth/auth.repository.js';
import { seedAdmin } from '../../src/modules/auth/seed-admin.js';
import { buildTestApp } from '../support/test-app.js';
import { useTestDatabase } from '../support/use-test-database.js';

const { db, pool } = useTestDatabase();
const app = buildTestApp({ db });
const users = createUserRepository(db);

const admin = { email: 'admin@example.com', password: 'seed password' };
const login = (body: object) => request(app).post('/api/auth/login').send(body);
const storedUsers = async () => (await pool.query('select email, role from users')).rows;

describe('seedAdmin', () => {
  it('creates an admin who can log in', async () => {
    await expect(seedAdmin(users, admin)).resolves.toBe('created');

    const response = await login(admin);
    expect(response.status).toBe(200);
    expect(response.body.user.role).toBe('admin');
  });

  it('changes nothing when run again, even with another password', async () => {
    await seedAdmin(users, admin);

    await expect(seedAdmin(users, { ...admin, password: 'another password' })).resolves.toBe(
      'exists',
    );
    expect(await storedUsers()).toEqual([{ email: admin.email, role: 'admin' }]);
    await login(admin).expect(200);
  });

  it('copes with two runs at once', async () => {
    const outcomes = await Promise.all([seedAdmin(users, admin), seedAdmin(users, admin)]);

    expect(outcomes.sort()).toEqual(['created', 'exists']);
  });

  // Someone may have registered the address first; do not hand them admin rights.
  it('refuses to promote an existing ordinary user', async () => {
    await request(app)
      .post('/api/auth/register')
      .send({ name: 'Eve', ...admin })
      .expect(201);

    await expect(seedAdmin(users, admin)).rejects.toThrow('non-admin account');
    expect(await storedUsers()).toEqual([{ email: admin.email, role: 'user' }]);
  });
});

describe('seed script', () => {
  const backendRoot = fileURLToPath(new URL('../..', import.meta.url));

  // Runs the real script. No .env file is loaded, only the variables given here.
  const runScript = (env: Record<string, string>) =>
    spawnSync(process.execPath, ['--import', 'tsx', 'src/scripts/seed-admin.ts'], {
      cwd: backendRoot,
      env,
      encoding: 'utf8',
      timeout: 40_000,
    });

  const seedEnv = () => ({
    DATABASE_URL: inject('testDatabaseUrl'),
    SEED_ADMIN_EMAIL: ' Admin@Example.com ',
    SEED_ADMIN_PASSWORD: admin.password,
  });

  it('creates the admin once and can be run again', { timeout: 90_000 }, async () => {
    const first = runScript(seedEnv());
    const second = runScript(seedEnv());

    expect([first.status, first.stdout.trim()]).toEqual([0, 'Admin created']);
    expect([second.status, second.stdout.trim()]).toEqual([
      0,
      'Admin already exists, nothing changed',
    ]);
    expect(await storedUsers()).toEqual([{ email: admin.email, role: 'admin' }]);
  });

  it('names missing or invalid variables without printing values', { timeout: 60_000 }, () => {
    const result = runScript({
      DATABASE_URL: 'postgresql://user:hunter2@localhost:5432/tickets',
      SEED_ADMIN_PASSWORD: 'short12',
    });

    expect(result.status).toBe(1);
    expect(result.stderr.trim()).toBe(
      'Invalid environment: SEED_ADMIN_EMAIL must be a valid email address; ' +
        'SEED_ADMIN_PASSWORD must be at least 8 characters',
    );
    expect(result.stdout).toBe('');
  });
});
