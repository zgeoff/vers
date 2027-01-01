import { implement } from '@orpc/server';
import { userContract } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import type { ActingContext } from '../types';
import { changePassword } from './handlers/change-password';
import { createPasswordResetToken } from './handlers/create-password-reset-token';
import { createUser } from './handlers/create-user';
import { readCurrentUser } from './handlers/read-current-user';
import { readUser } from './handlers/read-user';
import { resetPassword } from './handlers/reset-password';
import { updateEmail } from './handlers/update-email';
import { updateUser } from './handlers/update-user';
import { verifyPassword } from './handlers/verify-password';

interface CreateUserRouterDeps {
  readonly clock: Clock;
  readonly file: SQLiteFile;
}

export function createUserRouter(deps: CreateUserRouterDeps) {
  const os = implement(userContract).$context<ActingContext>();

  return {
    changePassword: os.changePassword.handler((opts) =>
      changePassword(deps.file, deps.clock, opts),
    ),
    createPasswordResetToken: os.createPasswordResetToken.handler((opts) =>
      createPasswordResetToken(deps.file, deps.clock, opts),
    ),
    createUser: os.createUser.handler((opts) => createUser(deps.file, deps.clock, opts)),
    getCurrentUser: os.getCurrentUser.handler((opts) => readCurrentUser(deps.file, opts)),
    getUser: os.getUser.handler((opts) => readUser(deps.file, opts)),
    resetPassword: os.resetPassword.handler((opts) => resetPassword(deps.file, deps.clock, opts)),
    updateEmail: os.updateEmail.handler((opts) => updateEmail(deps.file, deps.clock, opts)),
    updateUser: os.updateUser.handler((opts) => updateUser(deps.file, deps.clock, opts)),
    verifyPassword: os.verifyPassword.handler((opts) =>
      verifyPassword(deps.file, deps.clock, opts),
    ),
  };
}
