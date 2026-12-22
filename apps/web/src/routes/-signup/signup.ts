import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { runSignup } from './run-signup';

export const signup = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('signup expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => runSignup(ctx.data));
