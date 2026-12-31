import assert from 'node:assert/strict';
import type { ChainLink } from '@vers/play/contract';

export function pickFirstID(links: ReadonlyArray<ChainLink>): string {
  const [link] = links;

  assert.ok(link);

  return link.kind === 'entry' ? link.entry.id : link.step.id;
}
