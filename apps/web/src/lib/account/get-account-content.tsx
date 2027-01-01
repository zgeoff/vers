import { createServerFn } from '@tanstack/react-start';
import { renderServerComponent } from '@tanstack/react-start/rsc';
import { AccountContent } from '../../routes/-account/account-content';
import { requireAuth } from '../auth/require-auth';
import { withRequiredSession } from '../auth/with-required-session';
import { accountsClient } from '../rpc/clients/accounts-client';

export const getAccountContent = createServerFn({ method: 'GET' }).handler(async () => {
  await requireAuth();

  return withRequiredSession(async () => {
    const user = await accountsClient.user.getCurrentUser({});

    const twoFactorVerification = await accountsClient.verification.getVerification({
      target: user.id,
      type: '2fa',
    });

    const has2FA = twoFactorVerification !== null;

    const Renderable = await renderServerComponent(<AccountContent has2FA={has2FA} user={user} />);

    return { accountID: user.id, has2FA, Renderable };
  });
});
