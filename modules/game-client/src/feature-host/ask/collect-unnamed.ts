import type { Move } from '@vers/ledger-contract';
import { match } from 'ts-pattern';
import type { OwnedRow } from '../../live/items/types';
import type { Unnamed } from './types';

interface AskedMoves {
  readonly moves: ReadonlyArray<Move>;
  readonly avatarID: string;
  readonly owned: ReadonlyArray<OwnedRow>;
}

// the items that the avatar lacks and the other avatars, whose names only the game can tell
export function collectUnnamed(input: AskedMoves): Unnamed {
  const parts = input.moves.map(collectIDs);

  const owned = new Set(input.owned.map((row) => row.item.id));
  const itemIDs = new Set(parts.flatMap((part) => part.itemIDs));
  const avatarIDs = new Set(parts.flatMap((part) => part.avatarIDs));

  avatarIDs.delete(input.avatarID);

  return {
    itemIDs: [...itemIDs].filter((itemID) => !owned.has(itemID)),
    avatarIDs: [...avatarIDs],
  };
}

function collectIDs(move: Move): Unnamed {
  return match(move)
    .with({ kind: 'burn' }, (burn) => ({
      itemIDs: burn.goods.items,
      avatarIDs: [burn.from.avatarID],
    }))
    .with({ kind: 'give' }, (give) => ({
      itemIDs: give.goods.items,
      avatarIDs: [...(give.from.kind === 'avatar' ? [give.from.avatarID] : []), give.to.avatarID],
    }))
    .with({ kind: 'sell' }, (sale) => ({ itemIDs: [sale.itemID], avatarIDs: [sale.to] }))
    .with({ kind: 'hold' }, (hold) => ({
      itemIDs: [hold.itemID],
      avatarIDs: hold.terms.flatMap((term) => (term.to === 'anyone' ? [] : term.to)),
    }))
    .with({ kind: 'craft' }, (craft) => ({ itemIDs: [craft.itemID], avatarIDs: [] }))
    .with({ kind: 'release' }, () => ({ itemIDs: [], avatarIDs: [] }))
    .exhaustive();
}
