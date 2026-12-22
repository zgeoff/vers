import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { runLogin } from './run-login';

export const login = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('login expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => runLogin(ctx.data));
