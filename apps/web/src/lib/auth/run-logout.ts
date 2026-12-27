import { redirect } from '@tanstack/react-router';
import { logger } from '../../server/logger';
import { sessionClient } from '../rpc/clients/session-client';
import { readAuthSession } from './read-auth-session';
import { removeAuthSession } from './remove-auth-session';
import { toSafeRedirectPath } from './to-safe-redirect-path';

interface LogoutOptions {
  readonly deleteSession?: boolean;
  readonly redirectTo?: string;
}

export async function runLogout(options: LogoutOptions = {}): Promise<never> {
  const session = await readAuthSession();

  if (options.deleteSession === true && session.sessionID !== undefined) {
    const sessionID = session.sessionID;
    const actingUserID = session.userID ?? null;

    await sessionClient
      .deleteSession({ id: sessionID }, { context: { actingUserID } })
      .catch((error: unknown) => {
        logger.warn('session delete during logout failed', { error });
      });
  }

  // a taken-over session holds no tokens to clear, and its record must outlive the redirect to
  // login, or a worker that has not yet heard of the takeover keeps the offline work it voids
  if (options.deleteSession === true || session.supersededSessionID === undefined) {
    await removeAuthSession();
  }

  throw redirect({ href: toSafeRedirectPath(options.redirectTo, '/') });
}
