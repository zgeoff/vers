import { isDefinedError, safe } from '@orpc/client';
import { redirect } from '@tanstack/react-router';
import { NEW_CODE_HINT, USED_CODE_ERROR } from '../../lib/auth/constants';
import { requireAuth } from '../../lib/auth/require-auth';
import { verificationClient } from '../../lib/rpc/clients/verification-client';
import type { VerifyTwoFactorSetupResult } from './types';
import { VerifyTwoFactorSetupFormSchema } from './verify-two-factor-setup-form-schema';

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

  const [error, verification] = await safe(
    verificationClient.verifyCode({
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
          : 'Invalid or expired code',
      status: 'invalid-fields',
    };
  }

  await verificationClient.updateVerification({ id: verification.id, type: '2fa' });

  throw redirect({ to: '/settings' });
}
