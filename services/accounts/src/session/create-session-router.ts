import { implement } from '@orpc/server';
import { sessionContract } from '@vers/accounts-contract';
import type { SigningKeySet } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { ActingContext } from '../types';
import { consumeGrant } from './handlers/consume-grant';
import { consumePendingTransaction } from './handlers/consume-pending-transaction';
import { createPendingTransaction } from './handlers/create-pending-transaction';
import { createSession } from './handlers/create-session';
import { readPendingTransaction } from './handlers/read-pending-transaction';
import { readSession } from './handlers/read-session';
import { readSessions } from './handlers/read-sessions';
import { recordFailedAttempt } from './handlers/record-failed-attempt';
import { refreshTokens } from './handlers/refresh-tokens';
import { removeSession } from './handlers/remove-session';
import { reserveAttempt } from './handlers/reserve-attempt';
import { verifySession } from './handlers/verify-session';
import type { SessionSigningDeps } from './types';

interface CreateSessionRouterDeps extends SessionSigningDeps {
  readonly file: SQLiteFile;
  readonly signingKeySet: SigningKeySet;
}

export function createSessionRouter(deps: Readonly<CreateSessionRouterDeps>) {
  const os = implement(sessionContract).$context<ActingContext>();

  return {
    createSession: os.createSession.handler((opts) => createSession(deps.file, deps.clock, opts)),
    deleteSession: os.deleteSession.handler((opts) => removeSession(deps.file, opts)),
    getSession: os.getSession.handler((opts) => readSession(deps.file, opts)),
    getSessions: os.getSessions.handler((opts) => readSessions(deps.file, opts)),
    getSigningKeys: os.getSigningKeys.handler(() => deps.signingKeySet),
    refreshTokens: os.refreshTokens.handler((opts) => refreshTokens(deps.file, deps, opts)),
    stepUp: {
      consumeGrant: os.stepUp.consumeGrant.handler((opts) =>
        consumeGrant(deps.file, deps.clock, opts),
      ),
      consumePendingTransaction: os.stepUp.consumePendingTransaction.handler((opts) =>
        consumePendingTransaction(deps.file, deps.clock, opts),
      ),
      createPendingTransaction: os.stepUp.createPendingTransaction.handler((opts) =>
        createPendingTransaction(deps.file, deps.clock, opts),
      ),
      getPendingTransaction: os.stepUp.getPendingTransaction.handler((opts) =>
        readPendingTransaction(deps.file, deps.clock, opts),
      ),
      recordFailedAttempt: os.stepUp.recordFailedAttempt.handler((opts) =>
        recordFailedAttempt(deps.file, deps.clock, opts),
      ),
      reserveAttempt: os.stepUp.reserveAttempt.handler((opts) =>
        reserveAttempt(deps.file, deps.clock, opts),
      ),
    },
    verifySession: os.verifySession.handler((opts) => verifySession(deps.file, deps, opts)),
  };
}
