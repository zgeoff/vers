import { queries } from '../tables/queries';
import type { StoredGrant, TestFileDeps } from './types';

export function seedGrant(deps: TestFileDeps, grant: Omit<StoredGrant, 'createdAt'>): void {
  deps.file.run((tx) => {
    tx.all(
      queries.insertInto('accounts_step_up_grants').values({
        action: grant.action,
        created_at_ms: Date.now(),
        expires_at_ms: grant.expiresAt.getTime(),
        session_id: grant.sessionID,
        target: grant.target,
        token_hash: grant.tokenHash,
      }),
    );
  });
}
