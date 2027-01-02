import type { LedgerAnswer } from '@vers/ledger-contract';
import { P, match } from 'ts-pattern';
import { formatStuckItem } from '../live/items/format-stuck-item';

interface CraftOutcome {
  readonly answer:
    | LedgerAnswer
    | { readonly kind: 'cancelled' }
    | { readonly kind: 'recipe-changed' }
    | { readonly kind: 'does-not-fit' };

  // the recipe and the item, as the page calls them
  readonly recipe: string;
  readonly name: string;

  // what the player paid, or was asked to pay, in words
  readonly price: string;

  // whether the player's yes went out
  readonly hasAgreed: boolean;
}

// what the page says after a try to craft, with what the player can do about it
export function formatCraft(outcome: CraftOutcome): string {
  const name = outcome.name;
  const unchanged = `You paid nothing, and ${name} is as it was.`;

  return match(outcome.answer)
    .with({ kind: 'done' }, () => `You changed ${name}, for ${outcome.price}.`)
    .with({ kind: 'cancelled' }, () => `You left ${name} as it was.`)
    .with(
      { kind: 'recipe-changed' },
      () => `The recipe has changed. ${unchanged} Look at it again.`,
    )
    .with(
      { kind: 'does-not-fit' },
      () => `${outcome.recipe} can't add anything to ${name}. ${unchanged}`,
    )
    .with(
      { kind: 'in-use' },
      { kind: 'refused', why: P.union('held', 'not-yours', 'no-such-thing') },
      (stuck) => formatStuckItem(stuck, { name, verb: 'change', unchanged }),
    )
    .with({ kind: 'unknown' }, () =>
      outcome.hasAgreed
        ? `The game hasn't answered yet, so ${name} may have changed. Check it to find out. You can't pay twice.`
        : `The game could not be reached. ${unchanged} Try again.`,
    )
    .with(
      { kind: 'refused', why: 'too-little' },
      () => `You don't have ${outcome.price}. ${unchanged}`,
    )
    .with({ kind: 'refused' }, (refused) => `The game refused (${refused.why}). ${unchanged}`)
    .exhaustive();
}
