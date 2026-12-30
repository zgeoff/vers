import assert from 'node:assert/strict';
import type { Entry } from '@vers/chain';
import type { ChainLink } from '@vers/play/contract';

export function pickEntry(links: ReadonlyArray<ChainLink>, place: number): Entry {
  const link = links[place];

  assert.ok(link?.kind === 'entry');

  return link.entry;
}
