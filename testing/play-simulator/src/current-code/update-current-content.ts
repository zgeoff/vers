import { readContentDocument, readCurrentContentVersion } from '@vers/content-registry';
import type { DB } from '@vers/db';
import { toJSON } from '@vers/db';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import invariant from 'tiny-invariant';

// Edits the published rules in place, which no release does, so a fight that began under them comes
// out differently when it is played again.
export async function updateCurrentContent(db: Kysely<DB>): Promise<void> {
  const contentVersion = await readCurrentContentVersion(db);

  invariant(contentVersion !== undefined, 'the migrations publish the first rules');

  const document = await readContentDocument(db, contentVersion);

  invariant(document, 'the current rules always have a document');

  const encounter = {
    ...document.encounter,
    tuning: { ...document.encounter.tuning, waveCountMax: 1, waveCountMin: 1 },
  };

  // the database refuses an edit to published rules
  await sql`alter table content_versions disable trigger user`.execute(db);

  await db
    .updateTable('contentVersions')
    .set({ document: toJSON({ ...document, encounter }) })
    .where('contentVersion', '=', contentVersion)
    .execute();
}
