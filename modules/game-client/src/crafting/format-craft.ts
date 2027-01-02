import type { LedgerAnswer } from '@vers/ledger-contract';
import { match } from 'ts-pattern';

interface CraftOutcome {
  readonly answer:
    | LedgerAnswer
    | { readonly kind: 'cancelled' }
    | { readonly kind: 'recipe-changed' }
    | { readonly kind: 'does-not-fit' };

  // the recipe and the item, as the page calls them
  readonly recipe: string;
  readonly name: string;

  // what the player was asked to pay, in words
  readonly price: string;

  // whether the player's yes went out
  readonly hasAgreed: boolean;
}

// what the page says after a try to craft, with what the player can do about it
export function formatCraft(outcome: CraftOutcome): string {
  const name = outcome.name;
  const unchanged = `You paid nothing, and ${name} is as it was.`;

  return match(outcome.answer)
    .with({ kind: 'done' }, () => `${outcome.recipe} changed ${name}, for ${outcome.price}.`)
    .with({ kind: 'cancelled' }, () => `You left ${name} as it was.`)
    .with(
      { kind: 'recipe-changed' },
      { kind: 'refused', why: 'craft-changed' },
      () => `The recipe has changed. ${unchanged} Look at it again.`,
    )
    .with(
      { kind: 'does-not-fit' },
      { kind: 'refused', why: 'no-such-craft' },
      () => `${outcome.recipe} can't add anything to ${name}. ${unchanged}`,
    )
    .with(
      { kind: 'in-use' },
      () =>
        `${name} is still in use, by a fight that isn't paid yet or by another device. ${unchanged} Take it off there, or try again in a moment.`,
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
    .with(
      { kind: 'refused', why: 'held' },
      () => `${name} is held elsewhere, such as in a trade. Take it back before you change it.`,
    )
    .with(
      { kind: 'refused', why: 'not-yours' },
      { kind: 'refused', why: 'no-such-thing' },
      () => `${name} is no longer yours, so there is nothing to change.`,
    )
    .with({ kind: 'refused' }, (refused) => `The game refused (${refused.why}). ${unchanged}`)
    .exhaustive();
}
