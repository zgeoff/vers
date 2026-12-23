import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { buildCopyName } from './build-copy-name';
import { buildPlayerFilter } from './build-player-filter';
import { GAME_TABLES } from './constants';

export async function writeGameCopy(db: Kysely<DB>, avatarID: string): Promise<void> {
  await sql`create table ${buildCopyName('avatars', avatarID)} as select * from avatars where id = ${sql.lit(avatarID)}`.execute(
    db,
  );

  for (const name of GAME_TABLES) {
    const copy = buildCopyName(name, avatarID);

    await sql`create table ${copy} as select * from ${sql.table(name)} where ${buildPlayerFilter(name, avatarID)}`.execute(
      db,
    );
  }
}
