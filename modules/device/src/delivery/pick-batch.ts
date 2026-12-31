import type { ChainLink, DeliverInput } from '@vers/play/contract';
import type { SavedRight } from '../gear/types';

// the most that one request may hold
const MOST_RIGHTS = 100;

// The first links, with each right that they name. A restored game that lacks a right makes it
// again, and refuses the play for good when the right is missing, so the batch ends before a link
// whose right doesn't fit.
export function pickBatch(
  links: ReadonlyArray<ChainLink>,
  saved: ReadonlyArray<SavedRight>,
): Pick<DeliverInput, 'links' | 'rights'> {
  const known = new Map(saved.map((right) => [right.hash, right]));
  const named = new Map<string, DeliverInput['rights'][number]>();

  for (const [index, link] of links.entries()) {
    const facts = link.kind === 'entry' ? link.entry.facts : [];

    const added = facts
      .map((fact) => known.get(fact.hash))
      .filter((right) => right !== undefined)
      .filter((right) => !named.has(right.rightID));

    if (named.size + added.length > MOST_RIGHTS) {
      return { links: links.slice(0, index), rights: [...named.values()] };
    }

    for (const right of added) {
      named.set(right.rightID, { itemID: right.itemID, rightID: right.rightID });
    }
  }

  return { links, rights: [...named.values()] };
}
