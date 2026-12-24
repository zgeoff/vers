import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { buildCurrentEngineHashQuery } from './build-current-engine-hash-query';
import type { SimVersionRow, UpsertSimVersionInput } from './types';

export function upsertSimVersion(
  db: Kysely<DB>,
  input: Readonly<UpsertSimVersionInput>,
): Promise<SimVersionRow> {
  // the version this one replaces keeps its full retention days from now, however long it was the
  // current one
  return db
    .with('replaced', (qb) =>
      qb
        .updateTable('simVersions')
        .set({ retainedUntil: sql`now() + ${input.retentionDays} * interval '1 day'` })
        .where('engineHash', '=', buildCurrentEngineHashQuery(db))
        .where('engineHash', '!=', input.engineHash)
        .returning('engineHash'),
    )
    .insertInto('simVersions')
    .values({
      bunVersion: input.bunVersion,
      engineHash: input.engineHash,
      imageRef: input.imageRef,
      maxContentVersion: input.maxContentVersion,
      providerUrl: input.providerURL,
      retainedUntil: sql`now() + ${input.retentionDays} * interval '1 day'`,
      status: 'active',
    })
    .onConflict((oc) =>
      oc.column('engineHash').doUpdateSet({
        bunVersion: input.bunVersion,
        deployedAt: sql`now()`,
        imageRef: input.imageRef,
        maxContentVersion: input.maxContentVersion,
        providerUrl: input.providerURL,
        retainedUntil: sql`now() + ${input.retentionDays} * interval '1 day'`,
        status: 'active',
      }),
    )
    .returningAll()
    .executeTakeFirstOrThrow();
}
