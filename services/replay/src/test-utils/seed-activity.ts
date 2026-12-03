import type { Activities, DB } from '@vers/db';
import type { Insertable, Kysely, Selectable } from 'kysely';
import { updateReplayPendingChains } from '../queue/update-replay-pending-chains';
import { createMockActivityRow } from './factories/create-mock-activity-row';
import { seedAvatar } from './seed-avatar';

interface ActivitySeedDeps {
  readonly db: Kysely<DB>;
}

export async function seedActivity(
  deps: Readonly<ActivitySeedDeps>,
  input: Readonly<Partial<Insertable<Activities>>> = {},
): Promise<Selectable<Activities>> {
  let avatarId = input.avatarId;

  if (avatarId === undefined) {
    const avatar = await seedAvatar(deps);

    avatarId = avatar.id;
  }

  const row = await deps.db
    .insertInto('activities')
    .values(createMockActivityRow({ ...input, avatarId }))
    .returningAll()
    .executeTakeFirstOrThrow();

  await updateReplayPendingChains(deps.db, avatarId);

  return row;
}
