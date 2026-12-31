import type { Entry } from '@vers/chain';
import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import { parseStoredFact } from './parse-stored-fact';

// the facts that a stored entry names, a returned right's included
export function readGearFacts(tx: Tx, avatarID: string, entry: Pick<Entry, 'facts'>) {
  return entry.facts
    .filter((fact) => fact.id.startsWith('wear:'))
    .map((fact) => {
      const [row] = tx.all(
        play
          .selectFrom('play_rights')
          .select('fact_json')
          .where('avatar_id', '=', avatarID)
          .where('hash', '=', fact.hash),
      );

      return parseStoredFact(row?.fact_json ?? null);
    });
}
