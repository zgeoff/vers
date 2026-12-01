import { createId } from '@paralleldrive/cuid2';
import type { Insertable, Kysely, Selectable } from 'kysely';
import type { Activities, DB } from '../schema.generated';

interface ActivitySeedDeps {
  readonly db: Kysely<DB>;
}

interface ActivitySeedInput extends Partial<Insertable<Activities>> {
  readonly avatarId: string;
}

export function seedActivity(
  deps: Readonly<ActivitySeedDeps>,
  input: Readonly<ActivitySeedInput>,
): Promise<Selectable<Activities>> {
  const startHash = createId();

  return deps.db
    .insertInto('activities')
    .values({
      buildSnapshot: { level: 1, xp: 0 },
      contentVersion: '2',
      encounterNode: { difficulty: 1 },
      id: `act_${createId()}`,
      lastHash: startHash,
      scopeId: '0_0',
      scopeType: 'world_map_node',
      secretRef: 'worldmap',
      secretVersion: 1,
      seed: createId(),
      simVersion: 'engine-a',
      startHash,
      ...input,
    })
    .returningAll()
    .executeTakeFirstOrThrow();
}
