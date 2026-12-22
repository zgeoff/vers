import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { runChangePassword } from './run-change-password';

export const changePassword = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('changePassword expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => runChangePassword(ctx.data));
