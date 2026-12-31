import type { ItemID } from '@vers/ledger-contract';
import { hashReadFact } from '@vers/rules/contract';
import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';
import type { DeliverInput } from '../types';
import { readRightRow } from './read-right-row';
import { readWearFact } from './read-wear-fact';
import type { Preparation, RightReader } from './types';

interface NamedItem {
  readonly itemID: ItemID;

  // the hash of the fact covers the right, so an entry names one preparation of the item
  readonly hash: string;
}

type LiveRight =
  | { readonly kind: 'live' | 'gone' }
  | { readonly kind: 'lost'; readonly preparation: Preparation };

export function resolveLiveRight(
  tx: Tx,
  input: Pick<DeliverInput, 'avatarID' | 'historyID' | 'rights'>,
  named: NamedItem,
  ledger: RightReader,
): LiveRight {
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
    return { kind: ledger.readRight(avatarID, itemID) === null ? 'gone' : 'live' };
  }

  // a restored game can lack the preparation, and then makes the same fact from the ledger
  for (const sent of input.rights) {
    const right = { avatarID, historyID: input.historyID, itemID, rightID: sent.rightID };

    if (sent.itemID !== itemID || readRightRow(tx, right)) {
      continue;
    }

    const fact = readWearFact(right, ledger);

    if (fact && hashReadFact(fact) === named.hash) {
      return { kind: 'lost', preparation: { right, fact } };
    }
  }

  return { kind: 'gone' };
}
