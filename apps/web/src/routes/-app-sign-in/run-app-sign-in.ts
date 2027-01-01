import type { SubmissionResult } from '@conform-to/react';
import { parseWithZod } from '@conform-to/zod/v4';
import { redirect } from '@tanstack/react-router';
import { getLoginPathWithRedirect } from '../../lib/auth/get-login-path-with-redirect';
import { readAuthSession } from '../../lib/auth/read-auth-session';
import { runLogout } from '../../lib/auth/run-logout';
import { GENERIC_SUBMIT_ERROR } from '../../lib/forms/constants';
import type { PlayerAccounts } from '../../start-player-accounts';
import { appSignInSchema } from './app-sign-in-schema';

export async function runAppSignIn(
  formData: FormData,
  accounts: PlayerAccounts,
): Promise<SubmissionResult> {
  const submission = parseWithZod(formData, { schema: appSignInSchema });

  if (submission.status !== 'success') {
    return submission.reply();
  }

  const request = submission.value;

  const session = await readAuthSession();

  const answer =
    session.refreshToken === undefined
      ? ({ kind: 'signed-out' } as const)
      : await accounts.createAppCode({
          refreshToken: session.refreshToken,
          redirectAddress: request.redirectAddress,
          challenge: request.challenge,
        });

  if (answer.kind === 'unknown') {
    return submission.reply({ formErrors: [GENERIC_SUBMIT_ERROR] });
  }

  if (answer.kind === 'signed-out') {
    const search = new URLSearchParams(request).toString();

    return runLogout({
      redirectTo: getLoginPathWithRedirect({ pathname: '/app-sign-in', search: `?${search}` }),
    });
  }

  const address = new URL(request.redirectAddress);

  address.searchParams.set('code', answer.code);
  address.searchParams.set('state', request.state);
  throw redirect({ href: address.href });
}
