import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { runForceLogout } from './run-force-logout';

export const forceLogout = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('forceLogout expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => runForceLogout(ctx.data));
