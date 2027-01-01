import type { SubmissionResult } from '@conform-to/react';
import { parseWithZod } from '@conform-to/zod/v4';
import { isDefinedError, safe } from '@orpc/client';
import { createId } from '@paralleldrive/cuid2';
import { redirect } from '@tanstack/react-router';
import { buildAuthHref } from '../../lib/auth/build-auth-href';
import { checkHoneypot } from '../../lib/auth/check-honeypot';
import { requireAnonymous } from '../../lib/auth/require-anonymous';
import { SpamError } from '../../lib/auth/spam-error';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import { ResetPasswordFormSchema } from './reset-password-form-schema';

const INVALID_LINK_ERROR = 'This reset link is invalid or has expired.';

export async function resetPasswordHandler(
  formData: FormData,
): Promise<Response | SubmissionResult> {
  await requireAnonymous(formData.get('redirectTo'));

  try {
    checkHoneypot(formData);
  } catch (error) {
    if (error instanceof SpamError) {
      return new Response('Form not submitted properly', { status: 400 });
    }

    throw error;
  }

  const submission = parseWithZod(formData, { schema: ResetPasswordFormSchema });

  if (submission.status !== 'success') {
    return submission.reply();
  }

  const user = await accountsClient.user.getUser({ email: submission.value.email });

  // an unknown email makes the call too, under an id no account holds, so that a failed call
  // answers the same whether or not the account exists
  const [error] = await safe(
    accountsClient.user.resetPassword({
      id: user?.id ?? createId(),
      password: submission.value.password,
      resetToken: submission.value.resetToken,
    }),
  );

  if (error) {
    if (!isDefinedError(error)) {
      throw error;
    }

    return submission.reply({ formErrors: [INVALID_LINK_ERROR] });
  }

  await accountsClient.email.sendPasswordChanged({
    email: submission.value.email,
    to: submission.value.email,
  });

  throw redirect({ href: buildAuthHref('/login', { redirect: submission.value.redirectTo }) });
}
