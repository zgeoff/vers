import type { ChainLink, DeliverInput } from '@vers/play/contract';
import type { SavedRight } from '../gear/types';

// the most that one request may hold
const MOST_RIGHTS = 100;

// The rights that some links name, in the order of the links, so a request that is cut short keeps
// what its first links need. A restored game that lacks one makes it again.
export function collectNamedRights(
  links: ReadonlyArray<ChainLink>,
  rights: ReadonlyArray<SavedRight>,
): DeliverInput['rights'] {
  const known = new Map(rights.map((right) => [right.hash, right]));

  const hashes = new Set(
    links.flatMap((link) =>
      link.kind === 'entry' ? link.entry.facts.map((fact) => fact.hash) : [],
    ),
  );

  return Array.from(hashes, (hash) => known.get(hash))
    .filter((right) => right !== undefined)
    .slice(0, MOST_RIGHTS)
    .map((right) => ({ itemID: right.itemID, rightID: right.rightID }));
}
