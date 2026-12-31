import type { createDB } from '@vers/db';
import type { StoredVerification } from '../../test-utils/types';
import { createMockVerification } from '../../verification/test-utils/factories/create-mock-verification';

type VerificationType = '2fa' | '2fa-setup' | 'change-email' | 'onboarding';

interface SeedPostgresVerificationInput extends Partial<Omit<StoredVerification, 'type'>> {
  readonly target: string;
  readonly type: VerificationType;
}

export async function seedPostgresVerification(
  db: ReturnType<typeof createDB>,
  input: SeedPostgresVerificationInput,
): Promise<StoredVerification> {
  const verification = { ...createMockVerification(input), type: input.type };

  await db.insertInto('verifications').values(verification).execute();

  return verification;
}
