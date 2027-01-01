import type { SubmissionResult } from '@conform-to/react';
import { parseWithZod } from '@conform-to/zod/v4';
import { redirect } from '@tanstack/react-router';
import { buildAuthHref } from '../../lib/auth/build-auth-href';
import { checkHoneypot } from '../../lib/auth/check-honeypot';
import { requireAnonymous } from '../../lib/auth/require-anonymous';
import { SpamError } from '../../lib/auth/spam-error';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import { env } from '../../server/env';
import { ForgotPasswordFormSchema } from './forgot-password-form-schema';

export async function runForgotPassword(formData: FormData): Promise<Response | SubmissionResult> {
  await requireAnonymous(formData.get('redirectTo'));

  try {
    checkHoneypot(formData);
  } catch (error) {
    if (error instanceof SpamError) {
      return new Response('Form not submitted properly', { status: 400 });
    }

    throw error;
  }

  const submission = parseWithZod(formData, { schema: ForgotPasswordFormSchema });

  if (submission.status !== 'success') {
    return submission.reply();
  }

  const redirectTo = submission.value.redirectTo;

  const user = await accountsClient.user.getUser({ email: submission.value.email });

  if (user !== null) {
    const passwordReset = await accountsClient.user.createPasswordResetToken({ id: user.id });

    const resetPath = buildAuthHref('/reset-password', {
      email: submission.value.email,
      token: passwordReset.resetToken,
      redirect: redirectTo,
    });

    const resetURL = new URL(resetPath, env.PUBLIC_URL).toString();

    await accountsClient.email.sendResetPassword({ resetURL, to: submission.value.email });
  }

  throw redirect({ href: buildAuthHref('/reset-password-started', { redirect: redirectTo }) });
}
