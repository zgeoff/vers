import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { runOnboarding } from './run-onboarding';

export const onboarding = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('onboarding expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => runOnboarding(ctx.data));
