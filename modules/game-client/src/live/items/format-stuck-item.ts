import { match } from 'ts-pattern';

interface Words {
  // the item, as the page calls it
  readonly name: string;

  // what the player tried to do with it, such as "wear"
  readonly verb: string;

  // what the failed try left as it was
  readonly unchanged: string;
}

type Stuck =
  | { readonly kind: 'in-use' }
  | { readonly kind: 'refused'; readonly why: 'held' | 'no-such-thing' | 'not-yours' };

// what every page says of an item that the game won't let go of, with what the player can do about it
export function formatStuckItem(stuck: Stuck, words: Words): string {
  const name = words.name;

  return match(stuck)
    .with(
      { kind: 'in-use' },
      () =>
        `${name} is still in use, by a fight that isn't paid yet or by another device. ${words.unchanged} Take it off there, or try again in a moment.`,
    )
    .with(
      { why: 'held' },
      () => `${name} is held elsewhere. Take it back before you ${words.verb} it.`,
    )
    .with(
      { why: 'not-yours' },
      { why: 'no-such-thing' },
      () => `${name} is no longer yours, so there is nothing to ${words.verb}.`,
    )
    .exhaustive();
}
