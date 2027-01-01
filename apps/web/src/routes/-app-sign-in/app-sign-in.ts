import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { playerAccountsClient } from '../../lib/rpc/clients/player-accounts-client';
import { runAppSignIn } from './run-app-sign-in';

export const appSignIn = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('appSignIn expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => runAppSignIn(ctx.data, playerAccountsClient));
