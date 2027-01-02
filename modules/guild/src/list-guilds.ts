import type { Guild, Rows } from './types';

const PAGE = 500;

export function listGuilds(shared: Rows): ReadonlyArray<Guild> {
  const guilds: Array<Guild> = [];
  let afterID: string | null = null;

  do {
    const page: ReturnType<Rows['list']> = shared.list(afterID);

    guilds.push(...page.map((entry) => ({ ...entry.row, guildID: entry.id })));

    afterID = page.length === PAGE ? (page.at(-1)?.id ?? null) : null;
  } while (afterID !== null);

  return guilds;
}
