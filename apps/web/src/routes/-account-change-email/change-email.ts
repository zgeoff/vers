import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { runChangeEmail } from './run-change-email';

export const changeEmail = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('changeEmail expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => runChangeEmail(ctx.data));
