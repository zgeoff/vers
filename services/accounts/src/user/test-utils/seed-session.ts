import type { DB, Sessions } from '@vers/db';
import type { Insertable, Kysely, Selectable } from 'kysely';
import { createMockSession } from './factories/create-mock-session';

interface SessionSeedDeps {
  readonly db: Kysely<DB>;
}

interface SessionSeedInput extends Partial<Insertable<Sessions>> {
  readonly userId: string;
}

export function seedSession(
  deps: Readonly<SessionSeedDeps>,
  input: Readonly<SessionSeedInput>,
): Promise<Selectable<Sessions>> {
  const row = createMockSession(input);

  return deps.db.insertInto('sessions').values(row).returningAll().executeTakeFirstOrThrow();
}
