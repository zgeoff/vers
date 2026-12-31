import { queries } from '../tables/queries';
import type { TestFileDeps } from './types';

export function seedLastVerification(
  deps: TestFileDeps,
  verificationID: string,
  verifiedAt: Date,
): void {
  deps.file.run((tx) => {
    tx.all(
      queries
        .updateTable('accounts_verifications')
        .set({ last_verified_at_ms: verifiedAt.getTime() })
        .where('id', '=', verificationID),
    );
  });
}
