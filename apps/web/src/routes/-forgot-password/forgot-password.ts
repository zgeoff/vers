import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { runForgotPassword } from './run-forgot-password';

export const forgotPassword = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('forgotPassword expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => runForgotPassword(ctx.data));
