import { eq } from 'drizzle-orm';
import type { Database } from '../../db/client.js';
import { users } from '../../db/schema.js';
import { AppError } from '../../shared/app-error.js';
import { isUniqueViolation } from '../../shared/db-errors.js';

export type UserRecord = typeof users.$inferSelect;
export type NewUser = Pick<UserRecord, 'name' | 'email' | 'passwordHash'>;

/** The only place that queries the users table for auth. */
export function createUserRepository(db: Database) {
  return {
    async findByEmail(email: string): Promise<UserRecord | undefined> {
      const [user] = await db.select().from(users).where(eq(users.email, email));
      return user;
    },

    /** Returns false, changing nothing, if the email is already registered. */
    async createAdminIfAbsent(admin: NewUser): Promise<boolean> {
      const created = await db
        .insert(users)
        .values({ ...admin, role: 'admin' })
        .onConflictDoNothing({ target: users.email })
        .returning({ id: users.id });
      return created.length > 0;
    },

    async create(user: NewUser): Promise<UserRecord> {
      // No "does it exist?" query first: only the constraint is safe when two
      // requests race.
      try {
        const [created] = await db.insert(users).values(user).returning();
        return created!;
      } catch (error) {
        if (isUniqueViolation(error, 'users_email_unique')) {
          throw new AppError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
        }
        throw error;
      }
    },
  };
}

export type UserRepository = ReturnType<typeof createUserRepository>;
