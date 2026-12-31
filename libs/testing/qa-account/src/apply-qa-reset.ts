import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';

export interface ApplyQAResetInput {
  readonly all: boolean;
  readonly userID: string;
}

export interface QAResetResult {
  readonly activities: number;
  readonly avatars: number;
}

export function applyQAReset(
  db: Kysely<DB>,
  input: Readonly<ApplyQAResetInput>,
): Promise<QAResetResult> {
  return db.transaction().execute(async (trx) => {
    const avatars = await trx
      .selectFrom('avatars')
      .select('id')
      .where('userId', '=', input.userID)
      .execute();

    const avatarIDs = avatars.map((avatar) => avatar.id);

    if (avatarIDs.length === 0) {
      return { activities: 0, avatars: 0 };
    }

    const deleted = await trx
      .deleteFrom('activities')
      .where('avatarId', 'in', avatarIDs)
      .executeTakeFirst();

    const result = { activities: Number(deleted.numDeletedRows), avatars: avatarIDs.length };

    if (input.all) {
      // an avatar's row takes its chains, items, grants and active mark with it
      await trx.deleteFrom('avatars').where('id', 'in', avatarIDs).execute();

      return result;
    }

    await trx.deleteFrom('activityChains').where('avatarId', 'in', avatarIDs).execute();
    await trx.deleteFrom('avatarItems').where('avatarId', 'in', avatarIDs).execute();
    await trx.deleteFrom('avatarGrants').where('avatarId', 'in', avatarIDs).execute();

    await trx
      .updateTable('avatars')
      .set({ level: 1, xp: 0 })
      .where('id', 'in', avatarIDs)
      .execute();

    return result;
  });
}
