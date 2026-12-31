import { getTOTPAuthUri } from '@epic-web/totp';
import type { AccountsTables } from '../../tables/accounts.generated';

export function buildAuthenticatorURI(
  row: Readonly<
    Pick<
      AccountsTables['accounts_verifications'],
      'algorithm' | 'digits' | 'period' | 'secret' | 'target'
    >
  >,
): string {
  return getTOTPAuthUri({
    accountName: row.target,
    algorithm: row.algorithm,
    digits: row.digits,
    issuer: 'vers',
    period: row.period,
    secret: row.secret,
  });
}
