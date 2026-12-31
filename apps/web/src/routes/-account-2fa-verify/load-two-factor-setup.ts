import { redirect } from '@tanstack/react-router';
import { toDataURL } from 'qrcode';
import { requireAuth } from '../../lib/auth/require-auth';
import { withRequiredSession } from '../../lib/auth/with-required-session';
import { accountsClient } from '../../lib/rpc/clients/accounts-client';

export interface TwoFactorSetupData {
  readonly otpURI: string;
  readonly qrCodeDataURL: string;
  readonly target: string;
}

export async function loadTwoFactorSetup(): Promise<TwoFactorSetupData> {
  await requireAuth();

  return withRequiredSession(async () => {
    const user = await accountsClient.user.getCurrentUser({});

    const twoFactorVerification = await accountsClient.verification.getVerification({
      target: user.id,
      type: '2fa',
    });

    if (twoFactorVerification !== null) {
      throw redirect({ to: '/settings' });
    }

    const existingSetup = await accountsClient.verification.getVerification({
      target: user.id,
      type: '2fa-setup',
    });

    if (existingSetup === null) {
      await accountsClient.verification.createVerification({ target: user.id, type: '2fa-setup' });
    }

    const verificationURI = await accountsClient.verification.get2FAVerificationURI({
      target: user.id,
    });

    const qrCodeDataURL = await toDataURL(verificationURI.otpURI);

    return { otpURI: verificationURI.otpURI, qrCodeDataURL, target: user.id };
  });
}
