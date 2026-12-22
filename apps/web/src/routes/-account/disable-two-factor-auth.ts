import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { runDisableTwoFactorAuth } from './run-disable-two-factor-auth';

export const disableTwoFactorAuth = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('disableTwoFactorAuth expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => runDisableTwoFactorAuth(ctx.data));
