import type { ActivityChains, DB } from '@vers/db';
import type { Insertable, Kysely, Selectable } from 'kysely';
import { updateReplayPendingChains } from '../queue/update-replay-pending-chains';
import { createMockChainRow } from './factories/create-mock-chain-row';
import { seedAvatar } from './seed-avatar';

interface ChainSeedDeps {
  readonly db: Kysely<DB>;
}

export async function seedChain(
  deps: Readonly<ChainSeedDeps>,
  input: Readonly<Partial<Insertable<ActivityChains>>> = {},
): Promise<Selectable<ActivityChains>> {
  let avatarId = input.avatarId;

  if (avatarId === undefined) {
    const avatar = await seedAvatar(deps);

    avatarId = avatar.id;
  }

  const inserted = await deps.db
    .insertInto('activityChains')
    .values(createMockChainRow({ ...input, avatarId }))
    .returningAll()
    .executeTakeFirstOrThrow();

  await updateReplayPendingChains(deps.db, avatarId);

  return deps.db
    .selectFrom('activityChains')
    .selectAll()
    .where('avatarId', '=', inserted.avatarId)
    .where('scopeType', '=', inserted.scopeType)
    .where('scopeId', '=', inserted.scopeId)
    .executeTakeFirstOrThrow();
}
