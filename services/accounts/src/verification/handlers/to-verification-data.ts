import type { VerificationData } from '@vers/accounts-contract';
import { VerificationTypeSchema } from '@vers/accounts-contract';
import type { AccountsTables } from '../../tables/accounts.generated';

export function toVerificationData(
  row: Readonly<AccountsTables['accounts_verifications']>,
): VerificationData {
  return {
    id: row.id,
    target: row.target,
    type: VerificationTypeSchema.parse(row.type),
  };
}
