import { run2FA } from './run-2fa';
import { runChangeEmail } from './run-change-email';
import { runOnboarding } from './run-onboarding';
import type { RunVerificationContext } from './types';
import type { VerifyOTPType } from './verify-otp-type-schema';

type VerificationHandler = (ctx: Readonly<RunVerificationContext>) => Promise<void>;

const RUN_VERIFICATION_TYPE_STRATEGY: Record<VerifyOTPType, VerificationHandler> = {
  '2fa': run2FA,
  'change-email': runChangeEmail,
  onboarding: runOnboarding,
};

export function runVerification(
  type: VerifyOTPType,
  ctx: Readonly<RunVerificationContext>,
): Promise<void> {
  return RUN_VERIFICATION_TYPE_STRATEGY[type](ctx);
}
