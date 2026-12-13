import bcrypt from 'bcrypt';
import { AppError } from '../../shared/app-error.js';
import type { UserRepository } from './auth.repository.js';
import { BCRYPT_COST } from './auth.service.js';
import type { Credentials } from './auth.service.js';

/**
 * Makes sure an admin with this email exists. Safe to run repeatedly: an
 * existing admin keeps their password.
 */
export async function seedAdmin(
  users: UserRepository,
  { email, password }: Credentials,
): Promise<'created' | 'exists'> {
  const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
  if (await users.createAdminIfAbsent({ name: 'Admin', email, passwordHash })) return 'created';

  const existing = await users.findByEmail(email);
  if (existing?.role === 'admin') return 'exists';

  // Promoting would give admin rights to whoever chose that account's password.
  throw new AppError(
    409,
    'EMAIL_TAKEN',
    'SEED_ADMIN_EMAIL belongs to a non-admin account; nothing was changed',
  );
}
