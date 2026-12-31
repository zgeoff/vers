import { generateTOTP } from '@epic-web/totp';
import { createId } from '@paralleldrive/cuid2';
import type { VerificationType } from '@vers/accounts-contract';
import type { AccountsTables } from '../../tables/accounts.generated';
import type { NewVerification } from '../types';

// no 0, O, or I: they read alike to a person typing the code
const TOTP_CHARSET = 'ABCDEFGHJKLMNPQRSTUVWXYZ123456789';
const TWO_FACTOR_CHARSET = '0123456789';

const VERIFICATION_TYPE_TO_CHARSET: Record<VerificationType, string> = {
  '2fa': TWO_FACTOR_CHARSET,
  '2fa-setup': TWO_FACTOR_CHARSET,
  'change-email': TOTP_CHARSET,
  onboarding: TOTP_CHARSET,
};

interface CodeLifetime {
  readonly expires: boolean;
  readonly periodSeconds: number;
}

const EMAILED_CODE_LIFETIME: CodeLifetime = { expires: true, periodSeconds: 600 };
const AUTHENTICATOR_CODE_LIFETIME: CodeLifetime = { expires: false, periodSeconds: 30 };

const VERIFICATION_TYPE_TO_LIFETIME: Record<VerificationType, CodeLifetime> = {
  '2fa': AUTHENTICATOR_CODE_LIFETIME,
  '2fa-setup': AUTHENTICATOR_CODE_LIFETIME,
  'change-email': EMAILED_CODE_LIFETIME,
  onboarding: EMAILED_CODE_LIFETIME,
};

interface CreatedVerification {
  readonly expiresAt: Date | null;
  readonly otp: string;
  readonly row: AccountsTables['accounts_verifications'];
}

export async function createVerificationRow(
  verification: NewVerification,
  nowMs: number,
): Promise<CreatedVerification> {
  const lifetime = VERIFICATION_TYPE_TO_LIFETIME[verification.type];
  const period = verification.period ?? lifetime.periodSeconds;

  const expiresAt =
    verification.expiresAt === undefined
      ? pickDefaultExpiry(lifetime, period, nowMs)
      : verification.expiresAt;

  const { otp, ...totpConfig } = await generateTOTP({
    algorithm: 'SHA-256',
    charSet: VERIFICATION_TYPE_TO_CHARSET[verification.type],
    period,
  });

  const row = {
    algorithm: totpConfig.algorithm,
    char_set: totpConfig.charSet,
    created_at_ms: nowMs,
    digits: totpConfig.digits,
    expires_at_ms: expiresAt === null ? null : expiresAt.getTime(),
    id: createId(),
    last_verified_at_ms: null,
    last_verified_code: null,
    period: totpConfig.period,
    secret: totpConfig.secret,
    target: verification.target,
    type: verification.type,
  };

  return { expiresAt, otp, row };
}

// verifyTOTP also accepts the periods either side of the current one, so the period alone keeps a
// code valid for one to two periods; the expiry caps an emailed code at exactly one period
function pickDefaultExpiry(lifetime: CodeLifetime, period: number, nowMs: number): Date | null {
  return lifetime.expires ? new Date(nowMs + period * 1000) : null;
}
