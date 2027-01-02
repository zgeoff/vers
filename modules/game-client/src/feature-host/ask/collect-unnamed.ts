import type { Move } from '@vers/ledger-contract';
import { match } from 'ts-pattern';
import type { OwnedRow } from '../../live/items/types';
import type { Unnamed } from './types';

interface AskedMoves {
  readonly moves: ReadonlyArray<Move>;
  readonly avatarID: string;
  readonly owned: ReadonlyArray<OwnedRow>;
}

// what only the game can tell: the items that the avatar lacks, the other avatars, and what each
// craft may add
export function collectUnnamed(input: AskedMoves): Unnamed {
  const parts = input.moves.map(collectIDs);

  const owned = new Set(input.owned.map((row) => row.item.id));
  const itemIDs = new Set(parts.flatMap((part) => part.itemIDs ?? []));
  const avatarIDs = new Set(parts.flatMap((part) => part.avatarIDs ?? []));

  avatarIDs.delete(input.avatarID);

  return {
    itemIDs: [...itemIDs].filter((itemID) => !owned.has(itemID)),
    avatarIDs: [...avatarIDs],
    crafts: parts.flatMap((part) => part.crafts ?? []),
  };
}

function collectIDs(move: Move): Partial<Unnamed> {
  return match(move)
    .returnType<Partial<Unnamed>>()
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
    .with({ kind: 'craft' }, (craft) => ({
      itemIDs: [craft.itemID],
      crafts: [{ itemID: craft.itemID, craft: craft.craft, revision: craft.revision }],
    }))
    .with({ kind: 'release' }, () => ({}))
    .exhaustive();
}
