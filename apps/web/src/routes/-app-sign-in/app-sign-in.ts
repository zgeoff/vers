import { createServerFn } from '@tanstack/react-start';
import invariant from 'tiny-invariant';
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
  .handler((ctx) => {
    invariant(playerAccountsClient !== null, 'the page answers 404 without the client');

    return runAppSignIn(ctx.data, playerAccountsClient);
  });
