import { z } from 'zod/mini';
import { parseNodeRecord } from '../parse-node-record';
import type { Entries } from '../types';
import { addCounter } from './add-counter';
import { buildSchemas } from './build-schemas';
import { pickStagePay } from './pick-stage-pay';

export function buildCloseStage(): Entries['close-stage'] {
  const schema = buildSchemas();
  const hash = z.string().check(z.regex(/^[a-f0-9]{64}$/u));

  const body = z.strictObject({
    stageID: schema.StageIDSchema,
    lastStepID: z.nullable(hash),
    end: z.enum(['ended', 'left']),
    atMs: schema.TimeSchema,
  });

  const parseBody: Entries['close-stage']['parseBody'] = (value) =>
    body.safeParse(value, { jitless: true }).data;

  return {
    role: 'closes',
    parseTap: parseBody,
    parseBody,
    collectFacts: () => [],
    collectReads(_, core, choice) {
      const stage = core.openStage;

      return stage && choice.stageID === stage.id ? [{ kind: 'node', id: stage.place.nodeID }] : [];
    },
    completeBody: (_, __, choice) => choice,
    apply(context, core, choice) {
      const stage = core.openStage;

      if (!stage || choice.stageID !== stage.id) {
        return { kind: 'refused', reason: 'stage-not-open' };
      }

      if (context.version !== stage.version) {
        return { kind: 'refused', reason: 'stage-version-differs' };
      }

      const outcome = context.playStage(stage.input, Math.min(choice.atMs, stage.input.maximumMs));

      if (outcome.end === 'running' && choice.end === 'ended') {
        return { kind: 'refused', reason: 'stage-not-over' };
      }

      const { chargedMs, xp, ...pay } = pickStagePay(context.content, stage, core.xp, outcome);
      const key = { kind: 'node', id: stage.place.nodeID } as const;

      const puts =
        outcome.end === 'won'
          ? [{ key, value: { ...parseNodeRecord(context.records.read(key)), isCleared: true } }]
          : [];

      return {
        kind: 'applied',
        core: {
          ...core,
          openStage: null,
          xp: core.xp + xp,
          playedMs: addCounter(core.playedMs, chargedMs),
        },
        playedMs: chargedMs,
        puts,
        pay,
      };
    },
  };
}
