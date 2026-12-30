import type { SigningKeySet } from '@vers/accounts-contract';
import type { DB } from '@vers/db';
import type { JobQueue } from '@vers/jobs';
import type { ServiceContext } from '@vers/service-runtime';
import type { BackgroundWork } from '@zgeoff/std';
import type { CryptoKey } from 'jose';
import type { Kysely } from 'kysely';
import { buildEmailRouter } from './email/build-email-router';
import type { EmailJobPayloads } from './email/create-email-job-queue';
import { createSessionRouter } from './session/create-session-router';
import { createUserRouter } from './user/create-user-router';
import { createVerificationRouter } from './verification/create-verification-router';

interface CreateAccountsRouterDeps {
  readonly apiIdentifier: string;
  readonly background: BackgroundWork;
  readonly db: Kysely<DB>;
  readonly keyID: string;
  readonly logger: ServiceContext['logger'];
  readonly queue: JobQueue<EmailJobPayloads>;
  readonly signingKey: CryptoKey;
  readonly signingKeySet: SigningKeySet;
  readonly stopSignal: AbortSignal;
}

export function createAccountsRouter(deps: Readonly<CreateAccountsRouterDeps>) {
  return {
    email: buildEmailRouter({
      background: deps.background,
      logger: deps.logger,
      queue: deps.queue,
      stopSignal: deps.stopSignal,
    }),
    session: createSessionRouter({
      apiIdentifier: deps.apiIdentifier,
      db: deps.db,
      keyID: deps.keyID,
      signingKey: deps.signingKey,
      signingKeySet: deps.signingKeySet,
    }),
    user: createUserRouter({ db: deps.db }),
    verification: createVerificationRouter({ db: deps.db }),
  };
}

export type AccountsRouter = ReturnType<typeof createAccountsRouter>;
