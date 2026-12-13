import { z } from 'zod';
import { isStorableText, unstorableText } from '../../shared/text.js';

const MIN_PASSWORD_LENGTH = 8;
// The longest address that mail servers accept.
const MAX_EMAIL_LENGTH = 254;
const MAX_NAME_LENGTH = 200;
// bcrypt ignores everything past this, so longer passwords are refused.
const MAX_PASSWORD_BYTES = 72;

const bodyRequired = 'A JSON body is required';
const emailMessage = 'must be a valid email address';

const passwordText = z
  .string({ error: 'is required' })
  .refine((value) => Buffer.byteLength(value) <= MAX_PASSWORD_BYTES, 'is too long');

export const password = passwordText.min(
  MIN_PASSWORD_LENGTH,
  `must be at least ${MIN_PASSWORD_LENGTH} characters`,
);

// Normalised first, then checked, so that one address is always one account.
export const email = z
  .string({ error: emailMessage })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: emailMessage }).max(MAX_EMAIL_LENGTH, emailMessage));

// Unknown keys, such as "role", are stripped.
export const registerSchema = z.object(
  {
    name: z
      .string({ error: 'is required' })
      .trim()
      .min(1, 'is required')
      .max(MAX_NAME_LENGTH, 'is too long')
      .refine(isStorableText, unstorableText),
    email,
    password,
  },
  { error: bodyRequired },
);

// No minimum length here: a wrong password is a 401, whatever its length.
export const loginSchema = z.object({ email, password: passwordText }, { error: bodyRequired });
