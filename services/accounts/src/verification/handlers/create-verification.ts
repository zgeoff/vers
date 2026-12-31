import type { VerificationData } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { NewVerification } from '../types';
import { createVerificationRow } from './create-verification-row';
import { toVerificationData } from './to-verification-data';
import { writeNewVerification } from './write-new-verification';

interface CreateVerificationOpts {
  readonly input: NewVerification;
}

export async function createVerification(
  file: SQLiteFile,
  opts: CreateVerificationOpts,
): Promise<VerificationData & { expiresAt: Date | null; otp: string }> {
  const created = await createVerificationRow(opts.input, Date.now());

  const stored = file.run((tx) => writeNewVerification(tx, created.row));

  return { ...toVerificationData(stored), expiresAt: created.expiresAt, otp: created.otp };
}
