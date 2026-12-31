import { queries } from '../../tables/queries';
import type { StoredVerification, TestFileDeps } from '../../test-utils/types';
import { createMockVerification } from './factories/create-mock-verification';

export function seedVerification(
  deps: TestFileDeps,
  input: Partial<StoredVerification> = {},
): StoredVerification {
  const verification = createMockVerification(input);

  deps.file.run((tx) => {
    tx.all(
      queries.insertInto('accounts_verifications').values({
        algorithm: verification.algorithm,
        char_set: verification.charSet,
        created_at_ms: verification.createdAt.getTime(),
        digits: verification.digits,
        expires_at_ms: verification.expiresAt?.getTime() ?? null,
        id: verification.id,
        last_verified_at_ms: verification.lastVerifiedAt?.getTime() ?? null,
        last_verified_code: verification.lastVerifiedCode,
        period: verification.period,
        secret: verification.secret,
        target: verification.target,
        type: verification.type,
      }),
    );
  });

  return verification;
}
