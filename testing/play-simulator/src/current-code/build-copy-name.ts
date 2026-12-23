import type { RawBuilder } from 'kysely';
import { sql } from 'kysely';
import invariant from 'tiny-invariant';
import type { GAME_TABLES } from './constants';

// two players can share one database, so each has copies of their own
export function buildCopyName(
  tableName: 'avatars' | (typeof GAME_TABLES)[number],
  avatarID: string,
): RawBuilder<unknown> {
  const name = `copy_${tableName}_${avatarID}`;

  // Postgres cuts a longer name short, so two players could end up with one copy
  invariant(name.length < 64, 'the player name is too long for a copy');

  return sql.table(name);
}
