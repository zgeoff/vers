import type { SubmissionResult } from '@conform-to/react';
import { parseWithZod } from '@conform-to/zod/v4';
import { isDefinedError, safe } from '@orpc/client';
import { redirect } from '@tanstack/react-router';
import { buildAuthHref } from '../../lib/auth/build-auth-href';
import { checkHoneypot } from '../../lib/auth/check-honeypot';
import { readVerifySession } from '../../lib/auth/read-verify-session';
import { requireAuth } from '../../lib/auth/require-auth';
import { SpamError } from '../../lib/auth/spam-error';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import { runVerification } from './run-verification';
import { VerifyOTPFormSchema } from './verify-otp-form-schema';

export async function verifyOTPHandler(formData: FormData): Promise<Response | SubmissionResult> {
  try {
    checkHoneypot(formData);
  } catch (error) {
    if (error instanceof SpamError) {
      return new Response('Form not submitted properly', { status: 400 });
    }

    throw error;
  }

  const submission = parseWithZod(formData, { schema: VerifyOTPFormSchema });

  if (submission.status !== 'success') {
    // every schema field's own message collapses to the one form-level error — there's only
    // the code field for a caller to fix, so a per-field message would be redundant noise
    return { ...submission.reply(), error: { '': ['Invalid code'] } };
  }

  // the confirmed address goes to the signed-in account, and a check uses the code up, so an
  // expired session signs in again first and keeps its code
  if (submission.value.type === 'change-email') {
    await requireAuth();
  }

  // the 2fa login target must come from the pending session, not the form: a caller holding any
  // 2fa-enabled account could otherwise pass a code for that account while the session being
  // completed belongs to a different user
  let target = submission.value.target;

  if (submission.value.type === '2fa') {
    const verifySession = await readVerifySession();

    const boundTarget = verifySession[VERIFY_SESSION_KEYS.login2FA.target];

    if (boundTarget === undefined) {
      throw redirect({ href: buildAuthHref('/login', { redirect: submission.value.redirect }) });
    }

    target = boundTarget;
  }

  const [verifyError] = await safe(
    accountsClient.verification.verifyCode({
      code: submission.value.code,
      target,
      type: submission.value.type,
    }),
  );

  if (verifyError) {
    if (!isDefinedError(verifyError)) {
      throw verifyError;
    }

    return submission.reply({ formErrors: ['Invalid or expired code'] });
  }

  // every type but `change-email` throws its own redirect before this line is reached
  await runVerification(submission.value.type, {
    redirectTo: submission.value.redirect,
    target,
  });

  return submission.reply();
}
