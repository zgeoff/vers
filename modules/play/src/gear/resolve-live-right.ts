import type { ItemID } from '@vers/ledger-contract';
import { hashReadFact } from '@vers/rules/contract';
import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { DeliverInput } from '../types';
import { readRightRow } from './read-right-row';
import { readWearFact } from './read-wear-fact';
import type { RightReader } from './types';
import { writeRight } from './write-right';

interface NamedItem {
  readonly itemID: ItemID;

  // the hash of the fact covers the right, so an entry names one preparation of the item
  readonly hash: string;
}

// whether the avatar holds the right that an entry names, or can hold it again
export function resolveLiveRight(
  tx: Tx,
  input: Pick<DeliverInput, 'avatarID' | 'historyID' | 'rights'>,
  named: NamedItem,
  ledger: RightReader,
) {
  const avatarID = input.avatarID;
  const itemID = named.itemID;

  const [saved] = tx.all(
    play
      .selectFrom('play_rights')
      .select('right_id')
      .where('avatar_id', '=', avatarID)
      .where('history_id', '=', input.historyID)
      .where('item_id', '=', itemID)
      .where('hash', '=', named.hash)
      .where('returned_at_ms', 'is', null),
  );

  if (saved) {
    return ledger.readRight(avatarID, itemID) !== null;
  }

  // a restored game can lack the preparation, and then makes the same fact from the ledger
  for (const sent of input.rights) {
    const right = { avatarID, historyID: input.historyID, itemID, rightID: sent.rightID };

    if (sent.itemID !== itemID || readRightRow(tx, right)) {
      continue;
    }

    const fact = readWearFact(right, ledger);

    if (fact && hashReadFact(fact) === named.hash) {
      return writeRight(tx, right, fact);
    }
  }

  return false;
}
