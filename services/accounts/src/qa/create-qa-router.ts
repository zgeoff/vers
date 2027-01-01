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

interface QAContext {
  // only a token of the original format carries one, or null when it names none
  readonly scope?: string | null;
}

export function createQARouter(deps: CreateQARouterDeps) {
  // oRPC runs a middleware set on one procedure only after it validates the input, which would show
  // a refused caller the input schema's issues first
  const os = implement(qaContract)
    .$context<QAContext>()
    .use((middleware) => {
      const scope = middleware.context.scope;

      if (scope !== undefined && scope !== 'qa:seed') {
        throw middleware.errors.FORBIDDEN({ data: {} });
      }

      return middleware.next();
    });

  return {
    createUser: os.createUser.handler((opts) => createQAUser(deps.file, deps.clock, opts)),
    getUser: os.getUser.handler((opts) => readQAUser(deps.file, opts)),
    hasUser: os.hasUser.handler((opts) => hasQAUser(deps.file, opts)),
    removeUser: os.removeUser.handler((opts) => removeQAUser(deps.file, opts)),
  };
}
