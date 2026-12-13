import type { Database } from '../../src/db/client.js';
import { users } from '../../src/db/schema.js';
import { createTokenService } from '../../src/modules/auth/token.js';
import { fixedClock, testSecret } from './test-app.js';

const tokens = createTokenService(testSecret, fixedClock);

/** A stored user, with the header that signs a request as them. */
export async function insertUser(
  db: Database,
  email = 'ada@example.com',
  role: 'user' | 'admin' = 'user',
) {
  const [user] = await db
    .insert(users)
    .values({ name: 'Ada', email, role, passwordHash: 'not-a-real-hash' })
    .returning();
  const headers = { Authorization: `Bearer ${tokens.sign({ id: user!.id, role })}` };
  return { id: user!.id, headers };
}
