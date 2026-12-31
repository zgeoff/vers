import { isDefinedError, safe } from '@orpc/client';
import { redirect } from '@tanstack/react-router';
import { checkStepUp } from '../../lib/auth/check-step-up';
import { findStepUpToken } from '../../lib/auth/find-step-up-token';
import { requireAuth } from '../../lib/auth/require-auth';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import { ChangePasswordFormSchema } from './change-password-form-schema';
import type { ChangePasswordResult } from './types';

const WRONG_PASSWORD: ChangePasswordResult = {
  formError: 'Current password is incorrect',
  status: 'invalid-credentials',
};

export async function runChangePassword(formData: FormData): Promise<ChangePasswordResult> {
  await requireAuth();

  const submission = ChangePasswordFormSchema.safeParse({
    confirmPassword: formData.get('confirmPassword'),
    currentPassword: formData.get('currentPassword'),
    password: formData.get('password'),
  });

  if (!submission.success) {
    const fieldErrors: Record<string, string> = {};

    for (const issue of submission.error.issues) {
      const [field] = issue.path;

      if (typeof field === 'string' && !(field in fieldErrors)) {
        fieldErrors[field] = issue.message;
      }
    }

    return { fieldErrors, status: 'invalid-fields' };
  }

  const user = await accountsClient.user.getCurrentUser({});

  const verified = await accountsClient.user.verifyPassword({
    email: user.email,
    password: submission.data.currentPassword,
  });

  if (!verified.success || verified.userID !== user.id) {
    return WRONG_PASSWORD;
  }

  const stepUp = await checkStepUp({
    action: 'ChangePassword',
    target: user.id,
    token: findStepUpToken(formData),
  });

  if (stepUp.status === 'required') {
    return { status: 'step-up-required', target: user.id, transactionID: stepUp.transactionID };
  }

  const [error] = await safe(
    accountsClient.user.changePassword({
      password: submission.data.password,
      passwordVersion: verified.passwordVersion,
    }),
  );

  if (error) {
    if (isDefinedError(error) && error.code === 'PASSWORD_CHANGED') {
      return WRONG_PASSWORD;
    }

    throw error;
  }

  throw redirect({ to: '/settings' });
}
