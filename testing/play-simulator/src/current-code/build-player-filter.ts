import type { RawBuilder } from 'kysely';
import { sql } from 'kysely';
import type { GAME_TABLES } from './constants';

// a table is created from a query with no bound parameters, so the ID goes in as a literal
export function buildPlayerFilter(
  tableName: (typeof GAME_TABLES)[number],
  avatarID: string,
): RawBuilder<unknown> {
  const id = sql.lit(avatarID);

  return tableName === 'activity_checkpoints'
    ? sql`activity_id in (select id from activities where avatar_id = ${id})`
    : sql`avatar_id = ${id}`;
}
