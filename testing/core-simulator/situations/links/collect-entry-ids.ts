import type { ChainLink } from '@vers/play/contract';

export function collectEntryIDs(links: ReadonlyArray<ChainLink>): Array<string> {
  return links.flatMap((link) => (link.kind === 'entry' ? [link.entry.id] : []));
}
