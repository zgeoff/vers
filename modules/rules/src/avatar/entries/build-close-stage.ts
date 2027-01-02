import { z } from 'zod/mini';
import { parseNodeRecord } from '../parse-node-record';
import type { ContentDocument, Entries, OpenStage, RunBreak } from '../types';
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
      const runBreak = outcome.end === 'won' ? pickBreak(context.content, stage) : null;

      const puts =
        outcome.end === 'won' && !runBreak
          ? [{ key, value: { ...parseNodeRecord(context.records.read(key)), isCleared: true } }]
          : [];

      return {
        kind: 'applied',
        core: {
          ...core,
          openStage: null,
          runBreak,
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

// null after the last stage of the run
function pickBreak(content: ContentDocument, stage: OpenStage): RunBreak | null {
  const activityID = stage.activityID;
  const nextStage = stage.place.stageNumber + 1;
  const activity = content.activities.find((candidate) => candidate.id === activityID);

  return activity?.stages[nextStage] ? { activityID, nodeID: stage.place.nodeID, nextStage } : null;
}
