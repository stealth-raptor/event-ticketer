import bcrypt from 'bcrypt';
import { AppError } from '../../shared/app-error.js';
import type { UserRecord, UserRepository } from './auth.repository.js';
import type { TokenService } from './token.js';

export const BCRYPT_COST = 12;
// Hash of a random string at BCRYPT_COST, compared against when no user exists
// so that both failures take the same time.
const DUMMY_HASH = '$2b$12$vvBlxd/Tfkd7AcsCbS34x.SXBvzLLZEVuBw/xnb/bIrsmYU/Xn/6i';

export interface Credentials {
  email: string;
  password: string;
}

export interface Registration extends Credentials {
  name: string;
}

/** The fields of a user that may leave the server. */
const toPublicUser = ({ id, name, email, role }: UserRecord) => ({ id, name, email, role });

export function createAuthService(users: UserRepository, tokens: TokenService) {
  const session = (user: UserRecord) => ({ user: toPublicUser(user), token: tokens.sign(user) });

  return {
    async register({ name, email, password }: Registration) {
      const passwordHash = await bcrypt.hash(password, BCRYPT_COST);
      // Fields are picked one by one, so a client cannot choose its role.
      return session(await users.create({ name, email, passwordHash }));
    },

    async login({ email, password }: Credentials) {
      const user = await users.findByEmail(email);
      // One answer for both failures, so it does not reveal who has an account.
      const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
      if (!user || !matches) {
        throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
      }
      return session(user);
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
