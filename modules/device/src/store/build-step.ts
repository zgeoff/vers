import type { Draft, PlayRows, PlayScope, PlayStep } from '../types';
import { META } from './constants';
import { pickMeta } from './pick-meta';

export function buildStep(
  playFormat: number,
  scope: PlayScope,
  decide: (draft: Draft, rows: PlayRows) => boolean,
): PlayStep {
  return {
    scope: [META, ...scope],
    decide: (rows) => {
      const draft: Draft = {
        meta: pickMeta(rows) ?? { sequence: 0, writer: null, playFormat },
        removes: [],
        puts: [],
        next: null,
      };

      if (!decide(draft, rows)) {
        return null;
      }

      return {
        removes: draft.removes,
        puts: [...draft.puts, { table: 'meta', id: [], value: draft.meta }],
        next: draft.next,
      };
    },
  };
}
