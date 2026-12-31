import { queries } from '../../tables/queries';
import type { StoredSession, TestFileDeps } from '../../test-utils/types';
import { createMockSession } from './factories/create-mock-session';

interface SeedSessionInput extends Partial<StoredSession> {
  readonly userID: string;
}

export function seedSession(deps: TestFileDeps, input: SeedSessionInput): StoredSession {
  const session = createMockSession(input);

  deps.file.run((tx) => {
    tx.all(
      queries.insertInto('accounts_sessions').values({
        created_at_ms: session.createdAt.getTime(),
        expires_at_ms: session.expiresAt.getTime(),
        id: session.id,
        ip_address: session.ipAddress,
        previous_refresh_token: session.previousRefreshToken,
        refresh_token: session.refreshToken,
        rotation_grace_until_ms: session.rotationGraceUntil?.getTime() ?? null,
        updated_at_ms: session.updatedAt.getTime(),
        user_id: session.userID,
        verified: session.verified ? 1 : 0,
      }),
    );
  });

  return session;
}
