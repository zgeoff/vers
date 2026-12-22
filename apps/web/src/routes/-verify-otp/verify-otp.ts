import { createServerFn } from '@tanstack/react-start';
import { limitAccountForm } from '../../lib/auth/limit-account-form';
import { verifyOTPHandler } from './verify-otp-handler';

export const verifyOTP = createServerFn({ method: 'POST' })
  .middleware([limitAccountForm])
  .validator((formData: unknown) => {
    if (!(formData instanceof FormData)) {
      throw new TypeError('verifyOTP expects a FormData submission');
    }

    return formData;
  })
  .handler((ctx) => verifyOTPHandler(ctx.data));
