import { implement } from '@orpc/server';
import { verificationContract } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { createVerification } from './handlers/create-verification';
import { read2FAVerificationURI } from './handlers/read-2fa-verification-uri';
import { readVerification } from './handlers/read-verification';
import { removeVerification } from './handlers/remove-verification';
import { updateVerification } from './handlers/update-verification';
import { verifyCode } from './handlers/verify-code';

interface CreateVerificationRouterDeps {
  readonly clock: Clock;
  readonly file: SQLiteFile;
}

export function createVerificationRouter(deps: CreateVerificationRouterDeps) {
  const os = implement(verificationContract);

  return {
    createVerification: os.createVerification.handler((opts) =>
      createVerification(deps.file, deps.clock, opts),
    ),
    deleteVerification: os.deleteVerification.handler((opts) =>
      removeVerification(deps.file, opts),
    ),
    get2FAVerificationURI: os.get2FAVerificationURI.handler((opts) =>
      read2FAVerificationURI(deps.file, opts),
    ),
    getVerification: os.getVerification.handler((opts) =>
      readVerification(deps.file, deps.clock, opts),
    ),
    updateVerification: os.updateVerification.handler((opts) =>
      updateVerification(deps.file, opts),
    ),
    verifyCode: os.verifyCode.handler((opts) => verifyCode(deps.file, deps.clock, opts)),
  };
}
