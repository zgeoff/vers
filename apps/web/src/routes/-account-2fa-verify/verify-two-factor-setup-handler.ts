import { isDefinedError, safe } from '@orpc/client';
import { redirect } from '@tanstack/react-router';
import { NEW_CODE_HINT, USED_CODE_ERROR } from '../../lib/auth/constants';
import { readAuthSession } from '../../lib/auth/read-auth-session';
import { requireAuth } from '../../lib/auth/require-auth';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';
import type { VerifyTwoFactorSetupResult } from './types';
import { VerifyTwoFactorSetupFormSchema } from './verify-two-factor-setup-form-schema';

const INVALID_CODE_ERROR = 'Invalid or expired code';

export async function verifyTwoFactorSetupHandler(
  formData: FormData,
): Promise<VerifyTwoFactorSetupResult> {
  await requireAuth();

  const submission = VerifyTwoFactorSetupFormSchema.safeParse({
    code: formData.get('code'),
    target: formData.get('target'),
  });

  if (!submission.success) {
    return { formError: 'Invalid code', status: 'invalid-fields' };
  }

  const authSession = await readAuthSession();

  // a check counts as the code's use, so it runs only for the signed-in player's own target
  if (submission.data.target !== authSession.userID) {
    return { formError: INVALID_CODE_ERROR, status: 'invalid-fields' };
  }

  const [error, verification] = await safe(
    accountsClient.verification.verifyCode({
      code: submission.data.code,
      target: submission.data.target,
      type: '2fa-setup',
    }),
  );

  if (error) {
    if (!isDefinedError(error)) {
      throw error;
    }

    return {
      formError:
        error.code === 'CODE_ALREADY_USED'
          ? `${USED_CODE_ERROR} ${NEW_CODE_HINT}`
          : INVALID_CODE_ERROR,
      status: 'invalid-fields',
    };
  }

  await accountsClient.verification.updateVerification({ id: verification.id, type: '2fa' });

  throw redirect({ to: '/settings' });
}
