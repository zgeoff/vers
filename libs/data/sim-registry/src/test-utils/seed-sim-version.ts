import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import type { SimVersionRow } from '../types';
import { createMockSimVersionRow } from './factories/create-mock-sim-version-row';

interface SimVersionSeedDeps {
  readonly db: Kysely<DB>;
}

export function seedSimVersion(
  deps: Readonly<SimVersionSeedDeps>,
  input: Readonly<Partial<SimVersionRow>> = {},
): Promise<SimVersionRow> {
  return deps.db
    .insertInto('simVersions')
    .values(createMockSimVersionRow(input))
    .returningAll()
    .executeTakeFirstOrThrow();
}
