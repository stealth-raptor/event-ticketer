import type { Database } from '../../db/client.js';
import { users } from '../../db/schema.js';

export type UserRecord = typeof users.$inferSelect;
export type NewUser = Pick<UserRecord, 'name' | 'email' | 'passwordHash'>;

/** The only place that queries the users table for auth. */
export function createUserRepository(db: Database) {
  return {
    async create(user: NewUser): Promise<UserRecord> {
      const [created] = await db.insert(users).values(user).returning();
      return created!;
    },
  };
}

export type UserRepository = ReturnType<typeof createUserRepository>;
