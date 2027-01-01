import { implement } from '@orpc/server';
import { qaContract } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { createQAUser } from './handlers/create-qa-user';
import { hasQAUser } from './handlers/has-qa-user';
import { readQAUser } from './handlers/read-qa-user';
import { removeQAUser } from './handlers/remove-qa-user';

interface CreateQARouterDeps {
  readonly clock: Clock;
  readonly file: SQLiteFile;
}

export function createQARouter(deps: CreateQARouterDeps) {
  const os = implement(qaContract);

  return {
    createUser: os.createUser.handler((opts) => createQAUser(deps.file, deps.clock, opts)),
    getUser: os.getUser.handler((opts) => readQAUser(deps.file, opts)),
    hasUser: os.hasUser.handler((opts) => hasQAUser(deps.file, opts)),
    removeUser: os.removeUser.handler((opts) => removeQAUser(deps.file, opts)),
  };
}
