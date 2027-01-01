import { redirect } from '@tanstack/react-router';
import { buildReturnRedirect } from '../../lib/auth/build-return-redirect';
import { readVerifySession } from '../../lib/auth/read-verify-session';
import { requireAnonymous } from '../../lib/auth/require-anonymous';
import type { VerifySessionData } from '../../lib/auth/types';
import { updateAuthSession } from '../../lib/auth/update-auth-session';
import { updateVerifySession } from '../../lib/auth/update-verify-session';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';

const CLEAR_PENDING_SESSION: VerifySessionData = {
  [VERIFY_SESSION_KEYS.loginLogout.email]: undefined,
  [VERIFY_SESSION_KEYS.loginLogout.redirect]: undefined,
  [VERIFY_SESSION_KEYS.loginLogout.sessionID]: undefined,
  [VERIFY_SESSION_KEYS.loginLogout.userID]: undefined,
};

export async function runForceLogout(formData: FormData): Promise<never> {
  const verifySession = await readVerifySession();

  const redirectTo = verifySession[VERIFY_SESSION_KEYS.loginLogout.redirect];

  await requireAnonymous(redirectTo);

  const intent = formData.get('intent');
  const sessionID = verifySession[VERIFY_SESSION_KEYS.loginLogout.sessionID];
  const actingUserID = verifySession[VERIFY_SESSION_KEYS.loginLogout.userID];

  if (intent !== 'confirm' || sessionID === undefined || actingUserID === undefined) {
    await updateVerifySession(CLEAR_PENDING_SESSION);

    throw redirect({ href: '/' });
  }

  const session = await accountsClient.session.getSession(
    { id: sessionID },
    { context: { actingUserID } },
  );

  const tokens = await accountsClient.session.verifySession(
    { id: sessionID },
    { context: { actingUserID } },
  );

  await updateVerifySession(CLEAR_PENDING_SESSION);

  const updateOptions = session === null ? {} : { expiresAt: session.expiresAt };

  await updateAuthSession(
    {
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
      sessionID,
      userID: actingUserID,
    },
    updateOptions,
  );

  throw buildReturnRedirect(redirectTo, '/respite');
}
