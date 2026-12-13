import { z } from 'zod';

const MIN_PASSWORD_LENGTH = 8;
// bcrypt ignores everything past this, so longer passwords are refused.
const MAX_PASSWORD_BYTES = 72;

const bodyRequired = 'A JSON body is required';
const emailMessage = 'must be a valid email address';

export const password = z
  .string({ error: 'is required' })
  .min(MIN_PASSWORD_LENGTH, `must be at least ${MIN_PASSWORD_LENGTH} characters`)
  .refine((value) => Buffer.byteLength(value) <= MAX_PASSWORD_BYTES, 'is too long');

// Normalised first, then checked, so that one address is always one account.
export const email = z
  .string({ error: emailMessage })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: emailMessage }));

// Unknown keys, such as "role", are stripped.
export const registerSchema = z.object(
  {
    name: z.string({ error: 'is required' }).trim().min(1, 'is required'),
    email,
    password,
  },
  { error: bodyRequired },
);
