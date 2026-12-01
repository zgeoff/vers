import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import type { ReleaseRow } from '../types';
import { createMockReleaseRow } from './factories/create-mock-release-row';

interface ReleaseSeedDeps {
  readonly db: Kysely<DB>;
}

export function seedRelease(
  deps: Readonly<ReleaseSeedDeps>,
  input: Readonly<Partial<ReleaseRow>> = {},
): Promise<ReleaseRow> {
  const { id: _id, ...values } = createMockReleaseRow(input);

  return deps.db.insertInto('releases').values(values).returningAll().executeTakeFirstOrThrow();
}
