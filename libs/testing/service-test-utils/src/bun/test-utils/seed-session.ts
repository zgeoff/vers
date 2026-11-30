import { createId } from '@paralleldrive/cuid2';
import type { DB, Sessions } from '@vers/db';
import type { Insertable, Kysely, Selectable } from 'kysely';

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
  return deps.db
    .insertInto('sessions')
    .values({
      expiresAt: new Date(Date.now() + 86_400_000),
      id: createId(),
      ipAddress: '203.0.113.7',
      refreshToken: createId(),
      ...input,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}
