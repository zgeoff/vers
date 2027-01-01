import type { SigningKeySet } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import type { CryptoKey } from 'jose';
import { buildEmailRouter } from './email/build-email-router';
import type { EmailJobPayloads } from './email/create-email-job-queue';
import type { JobQueue } from './jobs/create-job-queue';
import { createQARouter } from './qa/create-qa-router';
import { createSessionRouter } from './session/create-session-router';
import { createUserRouter } from './user/create-user-router';
import { createVerificationRouter } from './verification/create-verification-router';

interface CreateAccountsRouterDeps {
  readonly apiIdentifier: string;
  readonly clock: Clock;
  readonly file: SQLiteFile;
  readonly keyID: string;
  readonly queue: JobQueue<EmailJobPayloads>;
  readonly signingKey: CryptoKey;
  readonly signingKeySet: SigningKeySet;
}

export function createAccountsRouter(deps: Readonly<CreateAccountsRouterDeps>) {
  return {
    email: buildEmailRouter({ queue: deps.queue }),
    qa: createQARouter({ clock: deps.clock, file: deps.file }),
    session: createSessionRouter({
      apiIdentifier: deps.apiIdentifier,
      clock: deps.clock,
      file: deps.file,
      keyID: deps.keyID,
      signingKey: deps.signingKey,
      signingKeySet: deps.signingKeySet,
    }),
    user: createUserRouter({ clock: deps.clock, file: deps.file }),
    verification: createVerificationRouter({ clock: deps.clock, file: deps.file }),
  };
}

export type AccountsRouter = ReturnType<typeof createAccountsRouter>;
