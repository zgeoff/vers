import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { resetPasswordHandler } from './reset-password-handler';

export const resetPassword = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('resetPassword expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => resetPasswordHandler(ctx.data));
