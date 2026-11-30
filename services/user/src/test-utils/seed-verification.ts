import type { DB, Verifications } from '@vers/db';
import type { Insertable, Kysely, Selectable } from 'kysely';
import { createMockVerification } from './factories/create-mock-verification';

interface VerificationSeedDeps {
  readonly db: Kysely<DB>;
}

export function seedVerification(
  deps: Readonly<VerificationSeedDeps>,
  input: Readonly<Partial<Insertable<Verifications>>> = {},
): Promise<Selectable<Verifications>> {
  const row = createMockVerification(input);

  return deps.db.insertInto('verifications').values(row).returningAll().executeTakeFirstOrThrow();
}
