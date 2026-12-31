import { redirect } from '@tanstack/react-router';
import invariant from 'tiny-invariant';
import { checkStepUp } from '../../lib/auth/check-step-up';
import { findStepUpToken } from '../../lib/auth/find-step-up-token';
import { requireAuth } from '../../lib/auth/require-auth';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import { env } from '../../server/env';
import { ChangeEmailFormSchema } from './change-email-form-schema';
import type { ChangeEmailResult } from './types';

export async function runChangeEmail(formData: FormData): Promise<ChangeEmailResult> {
  await requireAuth();

  const submission = ChangeEmailFormSchema.safeParse({ email: formData.get('email') });

  if (!submission.success) {
    const [issue] = submission.error.issues;

    return {
      fieldErrors: { email: issue?.message ?? 'Email is invalid' },
      status: 'invalid-fields',
    };
  }

  const user = await accountsClient.user.getCurrentUser({});

  const stepUp = await checkStepUp({
    action: 'ChangeEmail',
    target: user.id,
    token: findStepUpToken(formData),
  });

  if (stepUp.status === 'required') {
    return { status: 'step-up-required', target: user.id, transactionID: stepUp.transactionID };
  }

  const verification = await accountsClient.verification.createVerification({
    target: submission.data.email,
    type: 'change-email',
  });

  invariant(verification.expiresAt, 'an emailed verification always expires');

  const linkParams = new URLSearchParams({
    code: verification.otp,
    target: submission.data.email,
    type: 'change-email',
  });

  const verificationURL = new URL(
    `/verify-otp?${linkParams.toString()}`,
    env.PUBLIC_URL,
  ).toString();

  await accountsClient.email.sendChangeEmailVerification({
    newEmail: submission.data.email,
    to: submission.data.email,
    usefulUntil: verification.expiresAt,
    verificationCode: verification.otp,
    verificationURL,
  });

  const searchParams = new URLSearchParams({
    target: submission.data.email,
    type: 'change-email',
  });

  throw redirect({ href: `/verify-otp?${searchParams.toString()}` });
}
