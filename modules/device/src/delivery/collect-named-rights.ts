import type { ChainLink, DeliverInput } from '@vers/play/contract';
import type { SavedRight } from '../gear/types';

// the most that one request may hold
const MOST_RIGHTS = 100;

// The rights to the items that some links name. A restored game that lacks one makes it again.
export function collectNamedRights(
  links: ReadonlyArray<ChainLink>,
  rights: ReadonlyArray<SavedRight>,
): DeliverInput['rights'] {
  const factIDs = new Set(
    links.flatMap((link) => (link.kind === 'entry' ? link.entry.facts.map((fact) => fact.id) : [])),
  );

  return rights
    .filter((right) => factIDs.has(`wear:${right.itemID}`))
    .slice(-MOST_RIGHTS)
    .map((right) => ({ itemID: right.itemID, rightID: right.rightID }));
}
