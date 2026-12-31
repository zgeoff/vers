import { createId } from '@paralleldrive/cuid2';
import type { DB } from '@vers/db';
import { buildLevelFromXP, buildXPThreshold } from '@vers/idle-core';
import type { Kysely } from 'kysely';
import type { LoadPlayer, LoadPlayerAccount } from './types';

// writes the avatars straight to the database, as the e2e stack seed does: a seeded level stands
// in for an avatar that played before the run
export async function writePlayerAccounts(
  db: Kysely<DB>,
  players: ReadonlyArray<LoadPlayer>,
  runID: string,
): Promise<Array<LoadPlayerAccount>> {
  const accounts = players.map((player) => ({
    avatarID: createId(),
    profile: player,
    userID: player.userID,
  }));

  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto('avatars')
      .values(
        accounts.map((account) => {
          const xp = buildXPThreshold(account.profile.level);

          return {
            id: account.avatarID,
            level: buildLevelFromXP(xp),
            name: `load${runID}${account.profile.index}`,
            seed: account.profile.index,
            userId: account.userID,
            xp,
          };
        }),
      )
      .execute();

    await trx
      .insertInto('activeAvatars')
      .values(accounts.map((account) => ({ avatarId: account.avatarID, userId: account.userID })))
      .execute();
  });

  return accounts;
}
