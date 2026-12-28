import type { Draft } from '../types';

export function buildNumber(draft: Draft) {
  const sequence = draft.meta.sequence + 1;

  draft.meta = { ...draft.meta, sequence };

  return sequence;
}
