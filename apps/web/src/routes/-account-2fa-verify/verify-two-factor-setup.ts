import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { verifyTwoFactorSetupHandler } from './verify-two-factor-setup-handler';

export const verifyTwoFactorSetup = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('verifyTwoFactorSetup expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => verifyTwoFactorSetupHandler(ctx.data));
