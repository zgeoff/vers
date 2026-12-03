import type { DB } from '@vers/db';
import type { Kysely } from 'kysely';
import { sql } from 'kysely';

interface AvatarChainsSeedDeps {
  readonly db: Kysely<DB>;
}

interface AvatarChainsSeedInput {
  readonly avatarCount: number;
}

// Many avatars, each with two flagged chains (scope 0_0 at priority 0, scope 0_1 at priority 10),
// written in one statement per table: seeding hundreds of avatars one by one is far over the test
// time limit.
export async function seedAvatarChains(
  deps: Readonly<AvatarChainsSeedDeps>,
  input: Readonly<AvatarChainsSeedInput>,
): Promise<void> {
  await sql`
    insert into users (id, email, name, username)
    select 'usr_' || n, 'player' || n || '@example.com', 'player' || n, 'player' || n
    from generate_series(1, ${input.avatarCount}::int) as n
  `.execute(deps.db);

  await sql`
    insert into avatars (id, name, user_id)
    select 'avt_' || n, 'avatar' || n, 'usr_' || n from generate_series(1, ${input.avatarCount}::int) as n
  `.execute(deps.db);

  await sql`
    insert into activity_chains
      (avatar_id, scope_type, scope_id, priority, replay_pending, genesis_seed, appended_next_seed, verified_next_seed)
    select 'avt_' || n, 'world_map_node', chain.scope_id, chain.priority, true, 'aa', 'aa', 'aa'
    from generate_series(1, ${input.avatarCount}::int) as n,
      (values ('0_0', 0), ('0_1', 10)) as chain (scope_id, priority)
  `.execute(deps.db);
}
