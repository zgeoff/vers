import type { Activities, DB } from '@vers/db';
import type { Insertable, Kysely } from 'kysely';

interface TamperedEncounterNodeSeedDeps {
  readonly db: Kysely<DB>;
}

interface TamperedEncounterNodeSeedInput {
  readonly activityID: string;
  readonly encounterNode: Insertable<Activities>['encounterNode'];
}

// A stored activity whose stamped encounter node differs from the one its seal derives: no code in
// the repo stamps a node that disagrees with the content it was derived from.
export async function seedTamperedEncounterNode(
  deps: Readonly<TamperedEncounterNodeSeedDeps>,
  input: Readonly<TamperedEncounterNodeSeedInput>,
): Promise<void> {
  await deps.db
    .updateTable('activities')
    .set({ encounterNode: input.encounterNode })
    .where('id', '=', input.activityID)
    .execute();
}
