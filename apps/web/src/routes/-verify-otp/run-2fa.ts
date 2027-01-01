import { redirect } from '@tanstack/react-router';
import { buildAuthHref } from '../../lib/auth/build-auth-href';
import { readVerifySession } from '../../lib/auth/read-verify-session';
import { runSessionSignIn } from '../../lib/auth/run-session-sign-in';
import { updateVerifySession } from '../../lib/auth/update-verify-session';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import type { RunVerificationContext } from './types';

export async function run2FA(ctx: Readonly<RunVerificationContext>): Promise<never> {
  const verifySession = await readVerifySession();

  const sessionID = verifySession[VERIFY_SESSION_KEYS.login2FA.sessionID];

  if (sessionID === undefined) {
    throw redirect({ href: buildAuthHref('/login', { redirect: ctx.redirectTo }) });
  }

  const [user, session] = await readLoginTarget(ctx.target, sessionID);

  if (user === null || session === null || session.userID !== ctx.target) {
    throw redirect({ href: buildAuthHref('/login', { redirect: ctx.redirectTo }) });
  }

  await updateVerifySession({
    [VERIFY_SESSION_KEYS.login2FA.sessionID]: undefined,
    [VERIFY_SESSION_KEYS.login2FA.target]: undefined,
  });

  return runSessionSignIn({ email: user.email, redirectTo: ctx.redirectTo, session });
}

async function readLoginTarget(target: string, sessionID: string) {
  const reads = [
    accountsClient.user.getUser({ id: target }),
    accountsClient.session.getSession({ id: sessionID }, { context: { actingUserID: target } }),
  ] as const;

  try {
    return await Promise.all(reads);
  } catch (error) {
    // the first failure is the outcome, but no request may outlive the call
    await Promise.allSettled(reads);

    throw error;
  }
}
