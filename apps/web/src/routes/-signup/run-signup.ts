import type { SubmissionResult } from '@conform-to/react';
import { parseWithZod } from '@conform-to/zod/v4';
import { redirect } from '@tanstack/react-router';
import invariant from 'tiny-invariant';
import { checkHoneypot } from '../../lib/auth/check-honeypot';
import { requireAnonymous } from '../../lib/auth/require-anonymous';
import { SpamError } from '../../lib/auth/spam-error';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import { env } from '../../server/env';
import { SignupFormSchema } from './signup-form-schema';

export async function runSignup(formData: FormData): Promise<Response | SubmissionResult> {
  await requireAnonymous();

  try {
    checkHoneypot(formData);
  } catch (error) {
    if (error instanceof SpamError) {
      return new Response('Form not submitted properly', { status: 400 });
    }

    throw error;
  }

  const submission = parseWithZod(formData, { schema: SignupFormSchema });

  if (submission.status !== 'success') {
    return submission.reply();
  }

  const email = submission.value.email;

  const existing = await accountsClient.user.getUser({ email });

  if (existing === null) {
    const verification = await accountsClient.verification.createVerification({
      target: email,
      type: 'onboarding',
    });

    invariant(verification.expiresAt, 'an emailed verification always expires');

    const linkParams = new URLSearchParams({
      code: verification.otp,
      target: email,
      type: 'onboarding',
    });

    const verificationURL = new URL(
      `/verify-otp?${linkParams.toString()}`,
      env.PUBLIC_URL,
    ).toString();

    await accountsClient.email.sendWelcome({
      to: email,
      usefulUntil: verification.expiresAt,
      verificationCode: verification.otp,
      verificationURL,
    });
  } else {
    await accountsClient.email.sendExistingAccount({ email, to: email });
  }

  const searchParams = new URLSearchParams({ target: email, type: 'onboarding' });

  throw redirect({ href: `/verify-otp?${searchParams.toString()}` });
}
