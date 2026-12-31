import type { SubmissionResult } from '@conform-to/react';
import { parseWithZod } from '@conform-to/zod/v4';
import { isDefinedError, safe } from '@orpc/client';
import { redirect } from '@tanstack/react-router';
import { getRequestIP } from '@tanstack/react-start/server';
import { checkHoneypot } from '../../lib/auth/check-honeypot';
import { requireAnonymous } from '../../lib/auth/require-anonymous';
import { runSessionSignIn } from '../../lib/auth/run-session-sign-in';
import { SpamError } from '../../lib/auth/spam-error';
import { updateVerifySession } from '../../lib/auth/update-verify-session';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import { LoginFormSchema } from './login-form-schema';

export async function runLogin(formData: FormData): Promise<Response | SubmissionResult> {
  await requireAnonymous();

  try {
    checkHoneypot(formData);
  } catch (error) {
    if (error instanceof SpamError) {
      return new Response('Form not submitted properly', { status: 400 });
    }

    throw error;
  }

  const submission = parseWithZod(formData, { schema: LoginFormSchema });

  if (submission.status !== 'success') {
    return submission.reply();
  }

  const verified = await accountsClient.user.verifyPassword({
    email: submission.value.email,
    password: submission.value.password,
  });

  if (!verified.success) {
    return submission.reply({ formErrors: ['Invalid email or password'] });
  }

  const [error, session] = await safe(
    accountsClient.session.createSession({
      ipAddress: getRequestIP() ?? '0.0.0.0',
      passwordVersion: verified.passwordVersion,
      rememberMe: submission.value.rememberMe,
      userID: verified.userID,
    }),
  );

  if (error) {
    if (isDefinedError(error) && error.code === 'PASSWORD_CHANGED') {
      return submission.reply({ formErrors: ['Invalid email or password'] });
    }

    throw error;
  }

  const twoFactorVerification = await accountsClient.verification.getVerification({
    target: verified.userID,
    type: '2fa',
  });

  if (twoFactorVerification !== null) {
    await updateVerifySession({
      [VERIFY_SESSION_KEYS.login2FA.sessionID]: session.id,
      [VERIFY_SESSION_KEYS.login2FA.target]: verified.userID,
    });

    const searchParams = new URLSearchParams({ target: verified.userID, type: '2fa' });

    if (submission.value.redirectTo !== undefined) {
      searchParams.set('redirect', submission.value.redirectTo);
    }

    throw redirect({ href: `/verify-otp?${searchParams.toString()}` });
  }

  return runSessionSignIn({
    email: submission.value.email,
    redirectTo: submission.value.redirectTo,
    session,
  });
}
