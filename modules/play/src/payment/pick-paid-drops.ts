import type { Item } from '@vers/item';
import type { Account, Mint } from '@vers/ledger';
import type { Name } from '@vers/ledger-contract';
import type { Drop } from '@vers/rules';

export function pickPaidDrops(
  drops: ReadonlyArray<Drop>,
  account: Pick<Account, 'counts'>,
): Pick<Mint, 'items' | 'counts'> {
  const items: Array<Item> = [];

  const totals = new Map<Name, number>();
  const grants = new Map(account.counts.map((count) => [count.name, count.grantID]));

  for (const drop of drops) {
    const mark = drop.needs;

    if (mark && grants.get(mark.name) !== mark.grantID) {
      continue;
    }

    if (drop.kind === 'item') {
      items.push(drop.item);
    } else {
      const name = drop.count.name;

      totals.set(name, (totals.get(name) ?? 0) + drop.count.amount);
    }
  }

  return { items, counts: Array.from(totals, ([name, amount]) => ({ name, amount })) };
}
