import type { LedgerAnswer } from '@vers/ledger-contract';
import { P, match } from 'ts-pattern';
import { formatStuckItem } from '../live/items/format-stuck-item';

interface SaleOutcome {
  readonly answer: LedgerAnswer | { readonly kind: 'cancelled' } | { readonly kind: 'not-wanted' };

  // the item, as the list calls it
  readonly name: string;

  // whether the player's yes went out
  readonly hasAgreed: boolean;
}

// what the shop says after a try to sell, with what the player can do about it
export function formatSale(outcome: SaleOutcome): string {
  const name = outcome.name;

  return match(outcome.answer)
    .with({ kind: 'done' }, (done) => `Sold ${name} for ${calculateGold(done.moved)} gold.`)
    .with({ kind: 'cancelled' }, () => `You kept ${name}.`)
    .with({ kind: 'not-wanted' }, () => `The shop doesn't buy ${name}. You still have it.`)
    .with(
      { kind: 'in-use' },
      { kind: 'refused', why: P.union('held', 'not-yours', 'no-such-thing') },
      (stuck) => formatStuckItem(stuck, { name, verb: 'sell', unchanged: 'You still have it.' }),
    )
    .with({ kind: 'unknown' }, () =>
      outcome.hasAgreed
        ? `The shop hasn't answered yet, so ${name} may be sold. Check the sale to find out. It can't be sold twice.`
        : `The shop could not be reached. You still have ${name}. Try again.`,
    )
    .with(
      { kind: 'refused', why: 'over-daily-limit' },
      () =>
        `The shop has no gold left today. You still have ${name}. Sell it after midnight UTC, when the shop buys again.`,
    )
    .with(
      { kind: 'refused', why: 'too-much' },
      () => `You can't hold that much gold. You still have ${name}. Spend some gold, then sell it.`,
    )
    .with(
      { kind: 'refused' },
      (refused) => `The game refused the sale (${refused.why}). You still have ${name}.`,
    )
    .exhaustive();
}

type Moved = Extract<LedgerAnswer, { kind: 'done' }>['moved'];

function calculateGold(moved: Moved): number {
  return moved.reduce(
    (total, part) =>
      part.kind === 'count' && part.count.name === 'gold' ? total + part.count.amount : total,
    0,
  );
}
