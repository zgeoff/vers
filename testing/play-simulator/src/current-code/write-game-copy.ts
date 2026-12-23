import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';
import { buildPlayerFilter } from './build-player-filter';
import { GAME_TABLES } from './constants';

// Each test has a database of its own, which takes one copy.
export async function writeGameCopy(db: Kysely<DB>, avatarID: string): Promise<void> {
  await sql`create table copy_avatars as select * from avatars where id = ${sql.lit(avatarID)}`.execute(
    db,
  );

  for (const name of GAME_TABLES) {
    const copy = sql.table(`copy_${name}`);

    await sql`create table ${copy} as select * from ${sql.table(name)} where ${buildPlayerFilter(name, avatarID)}`.execute(
      db,
    );
  }
}
