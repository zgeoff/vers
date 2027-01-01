import type { SubmissionResult } from '@conform-to/react';
import { parseWithZod } from '@conform-to/zod/v4';
import { isDefinedError, safe } from '@orpc/client';
import { getRequestIP } from '@tanstack/react-start/server';
import { checkHoneypot } from '../../lib/auth/check-honeypot';
import { runSessionSignIn } from '../../lib/auth/run-session-sign-in';
import { SpamError } from '../../lib/auth/spam-error';
import { updateVerifySession } from '../../lib/auth/update-verify-session';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import { logger } from '../../server/logger';
import { OnboardingFormSchema } from './onboarding-form-schema';
import { requireOnboardingSession } from './require-onboarding-session';

const ACCOUNT_EXISTS_ERROR =
  'An account with this email already exists. Enter its password to sign in, or log in instead.';

export async function runOnboarding(formData: FormData): Promise<Response | SubmissionResult> {
  const redirectTo = formData.get('redirectTo');

  const onboardingSession = await requireOnboardingSession({
    missingSessionReason: 'verification-lapsed',
    redirectTo: typeof redirectTo === 'string' ? redirectTo : undefined,
  });

  try {
    checkHoneypot(formData);
  } catch (error) {
    if (error instanceof SpamError) {
      return new Response('Form not submitted properly', { status: 400 });
    }

    throw error;
  }

  const submission = parseWithZod(formData, { schema: OnboardingFormSchema });

  if (submission.status !== 'success') {
    return submission.reply();
  }

  const [error, createdUser] = await safe(
    accountsClient.user.createUser({
      email: onboardingSession.email,
      name: submission.value.name,
      password: submission.value.password,
      username: submission.value.username,
    }),
  );

  if (error !== null && isDefinedError(error) && error.data.field === 'username') {
    return submission.reply({
      fieldErrors: { username: ['A user with that username already exists'] },
    });
  }

  if (error !== null && !isDefinedError(error)) {
    logger.error('onboarding account creation failed', { error });

    return submission.reply({ formErrors: ['Something went wrong. Please try again.'] });
  }

  const account =
    error === null
      ? { passwordVersion: createdUser.passwordVersion, userID: createdUser.id }
      : await readOnboardedAccount(onboardingSession.email, submission.value.password);

  if (account === null) {
    return submission.reply({ formErrors: [ACCOUNT_EXISTS_ERROR] });
  }

  const [sessionError, session] = await safe(
    accountsClient.session.createSession({
      ipAddress: getRequestIP() ?? '0.0.0.0',
      passwordVersion: account.passwordVersion,
      rememberMe: submission.value.rememberMe,
      userID: account.userID,
    }),
  );

  if (sessionError) {
    if (isDefinedError(sessionError) && sessionError.code === 'PASSWORD_CHANGED') {
      return submission.reply({ formErrors: [ACCOUNT_EXISTS_ERROR] });
    }

    throw sessionError;
  }

  await updateVerifySession({ [VERIFY_SESSION_KEYS.onboarding.email]: undefined });

  return runSessionSignIn({
    email: onboardingSession.email,
    redirectTo: submission.value.redirectTo,
    session,
  });
}

interface OnboardedAccount {
  readonly passwordVersion: number;
  readonly userID: string;
}

async function readOnboardedAccount(
  email: string,
  password: string,
): Promise<null | OnboardedAccount> {
  const verified = await accountsClient.user.verifyPassword({ email, password });

  if (!verified.success) {
    return null;
  }

  return { passwordVersion: verified.passwordVersion, userID: verified.userID };
}
