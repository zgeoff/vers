import type { SubmissionResult } from '@conform-to/react';
import { parseWithZod } from '@conform-to/zod/v4';
import { redirect } from '@tanstack/react-router';
import invariant from 'tiny-invariant';
import { buildAuthHref } from '../../lib/auth/build-auth-href';
import { checkHoneypot } from '../../lib/auth/check-honeypot';
import { requireAnonymous } from '../../lib/auth/require-anonymous';
import { SpamError } from '../../lib/auth/spam-error';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import { env } from '../../server/env';
import { SignupFormSchema } from './signup-form-schema';

export async function runSignup(formData: FormData): Promise<Response | SubmissionResult> {
  await requireAnonymous(formData.get('redirectTo'));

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
  const redirectTo = submission.value.redirectTo;

  const existing = await accountsClient.user.getUser({ email });

  if (existing === null) {
    const verification = await accountsClient.verification.createVerification({
      target: email,
      type: 'onboarding',
    });

    invariant(verification.expiresAt, 'an emailed verification always expires');

    const linkPath = buildAuthHref('/verify-otp', {
      code: verification.otp,
      target: email,
      type: 'onboarding',
      redirect: redirectTo,
    });

    const verificationURL = new URL(linkPath, env.PUBLIC_URL).toString();

    await accountsClient.email.sendWelcome({
      to: email,
      usefulUntil: verification.expiresAt,
      verificationCode: verification.otp,
      verificationURL,
    });
  } else {
    await accountsClient.email.sendExistingAccount({ email, to: email });
  }

  throw redirect({
    href: buildAuthHref('/verify-otp', {
      target: email,
      type: 'onboarding',
      redirect: redirectTo,
    }),
  });
}
