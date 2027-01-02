import type { Tx } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import { play } from '../storage/play';
import type { FightPage, SettledFight } from './types';

const PAGE_SIZE = 500;

// Play settles between two pages, and a fight that settles behind the last page waits for the next
// run of the tool. A ranking over weeks of play loses nothing by it.
export function readSettledFights(read: Tx['all'], afterID: string | null): FightPage {
  const over = play
    .selectFrom('play_entries as opened')
    .innerJoin('play_entries as next', (join) =>
      join.on('next.id', '=', (opened) =>
        opened
          .selectFrom('play_entries as later')
          .select('later.id')
          .whereRef('later.avatar_id', '=', 'opened.avatar_id')
          .whereRef('later.position', '>', 'opened.position')
          .where('later.role', 'in', ['opens', 'closes'])
          .where('later.void_at_ms', 'is', null)
          .orderBy('later.position')
          .limit(1),
      ),
    )
    .where('opened.role', '=', 'opens')
    .where('opened.void_at_ms', 'is', null)
    .where('next.settled_at_ms', 'is not', null);

  const rows = read(
    (afterID === null ? over : over.where('opened.id', '>', afterID))
      .select((ended) => [
        'opened.id',
        'opened.avatar_id',
        'next.role',
        ended
          .fn<string | null>('json_extract', ['next.entry_json', ended.val('$.body.end')])
          .as('end'),
      ])
      .orderBy('opened.id')
      .limit(PAGE_SIZE + 1),
  );

  const page = rows.slice(0, PAGE_SIZE);

  return {
    fights: page.map((row) => ({
      entryID: row.id,
      avatarID: row.avatar_id,
      end: pickEnd(row.role, row.end),
    })),
    nextID: rows.length > PAGE_SIZE ? (page.at(-1)?.id ?? null) : null,
  };
}

function pickEnd(nextRole: string, end: string | null): SettledFight['end'] {
  if (nextRole === 'opens') {
    return 'replaced';
  }

  invariant(end === 'ended' || end === 'left', 'Expected the end of a settled close');

  return end;
}
