import type { RawBuilder } from 'kysely';
import { sql } from 'kysely';
import type { GAME_TABLES } from './constants';

// two players can share one database, so each has copies of their own
export function buildCopyName(
  tableName: 'avatars' | (typeof GAME_TABLES)[number],
  avatarID: string,
): RawBuilder<unknown> {
  return sql.table(`copy_${tableName}_${avatarID}`);
}
