import { implement } from '@orpc/server';
import { sessionContract } from '@vers/accounts-contract';
import type { SigningKeySet } from '@vers/accounts-contract';
import type { ServiceContext } from '@vers/service-runtime';
import type { SQLiteFile } from '@vers/sqlite';
import type { CryptoKey } from 'jose';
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

interface CreateSessionRouterDeps {
  readonly apiIdentifier: string;
  readonly file: SQLiteFile;
  readonly keyID: string;
  readonly signingKey: CryptoKey;
  readonly signingKeySet: SigningKeySet;
}

export function createSessionRouter(deps: Readonly<CreateSessionRouterDeps>) {
  const os = implement(sessionContract).$context<ServiceContext>();

  return {
    createSession: os.createSession.handler((opts) => createSession(deps.file, opts)),
    deleteSession: os.deleteSession.handler((opts) => removeSession(deps.file, opts)),
    getSession: os.getSession.handler((opts) => readSession(deps.file, opts)),
    getSessions: os.getSessions.handler((opts) => readSessions(deps.file, opts)),
    getSigningKeys: os.getSigningKeys.handler(() => deps.signingKeySet),
    refreshTokens: os.refreshTokens.handler((opts) =>
      refreshTokens(
        deps.file,
        {
          apiIdentifier: deps.apiIdentifier,
          keyID: deps.keyID,
          now: () => new Date(),
          signingKey: deps.signingKey,
        },
        opts,
      ),
    ),
    stepUp: {
      consumeGrant: os.stepUp.consumeGrant.handler((opts) => consumeGrant(deps.file, opts)),
      consumePendingTransaction: os.stepUp.consumePendingTransaction.handler((opts) =>
        consumePendingTransaction(deps.file, opts),
      ),
      createPendingTransaction: os.stepUp.createPendingTransaction.handler((opts) =>
        createPendingTransaction(deps.file, opts),
      ),
      getPendingTransaction: os.stepUp.getPendingTransaction.handler((opts) =>
        readPendingTransaction(deps.file, opts),
      ),
      recordFailedAttempt: os.stepUp.recordFailedAttempt.handler((opts) =>
        recordFailedAttempt(deps.file, opts),
      ),
      reserveAttempt: os.stepUp.reserveAttempt.handler((opts) =>
        reserveAttempt(deps.file, { now: () => new Date() }, opts),
      ),
    },
    verifySession: os.verifySession.handler((opts) =>
      verifySession(
        deps.file,
        { apiIdentifier: deps.apiIdentifier, keyID: deps.keyID, signingKey: deps.signingKey },
        opts,
      ),
    ),
  };
}
