import { z } from 'zod/mini';
import type { Entries } from '../types';

export function buildEndRun(): Entries['end-run'] {
  const body = z.strictObject({});

  const parseBody: Entries['end-run']['parseBody'] = (value) =>
    body.safeParse(value, { jitless: true }).data;

  return {
    role: 'other',
    parseTap: parseBody,
    parseBody,
    collectFacts: () => [],
    collectReads: () => [],
    completeBody: (_, __, choice) => choice,
    apply(_, core) {
      if (!core.runBreak) {
        return { kind: 'refused', reason: 'run-at-break' };
      }

      return {
        kind: 'applied',
        core: { ...core, runBreak: null },
        puts: [],
        playedMs: 0,
        pay: null,
      };
    },
  };
}
