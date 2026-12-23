import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { buildCopyName } from './build-copy-name';
import { buildPlayerFilter } from './build-player-filter';
import { GAME_TABLES } from './constants';

export async function updateFromGameCopy(db: Kysely<DB>, avatarID: string): Promise<void> {
  await db.transaction().execute(async (trx) => {
    for (const name of GAME_TABLES.toReversed()) {
      await sql`delete from ${sql.table(name)} where ${buildPlayerFilter(name, avatarID)}`.execute(
        trx,
      );
    }

    for (const name of GAME_TABLES) {
      await sql`insert into ${sql.table(name)} select * from ${buildCopyName(name, avatarID)}`.execute(
        trx,
      );
    }

    await sql`
      update avatars set
        level = copy.level,
        sim_budget_ms = copy.sim_budget_ms,
        sim_metered_at = copy.sim_metered_at,
        xp = copy.xp
      from ${buildCopyName('avatars', avatarID)} as copy
      where avatars.id = copy.id
    `.execute(trx);
  });
}
