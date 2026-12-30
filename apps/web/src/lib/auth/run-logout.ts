import { redirect } from '@tanstack/react-router';
import { logger } from '../../server/logger';
import { accountsClient } from '../rpc/clients/accounts-client';
import { isSupersededAuthSession } from './is-superseded-auth-session';
import { readAuthSession } from './read-auth-session';
import { recordSignedOutSession } from './record-signed-out-session';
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

    await accountsClient.session
      .deleteSession({ id: sessionID }, { context: { actingUserID } })
      .catch((error: unknown) => {
        logger.warn('session delete during logout failed', { error });
      });

    // a call another tab sent before this sign-out can find the row gone and answer with a
    // takeover marker after this response lands; the record lets later calls tell the two apart
    await recordSignedOutSession(sessionID);
  }

  // a takeover's marker holds no tokens and outlives the logout, so the worker still hears of the
  // takeover after the page sends this browser to the login screen
  if (!isSupersededAuthSession(session)) {
    await removeAuthSession();
  }

  throw redirect({ href: toSafeRedirectPath(options.redirectTo, '/') });
}
