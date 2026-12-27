import { stringifyCanonical } from '@vers/canonical-json';
import { formatStageID } from '@vers/chain';
import { z } from 'zod/mini';
import { buildStageInput } from '../map/build-stage-input';
import { collectNeighbours } from '../map/collect-neighbours';
import { parseNodeRecord } from '../parse-node-record';
import { pickBuild } from '../pick-build';
import type { Entries, OpenStageBody } from '../types';
import { addCounter } from './add-counter';
import { buildSchemas } from './build-schemas';

export function buildOpenStage(): Entries['open-stage'] {
  const schema = buildSchemas();

  const fields = {
    run: z.strictObject({
      kind: z.literal('start'),
      activityID: schema.IDSchema,
      nodeID: schema.NodeSchema,
    }),
    marks: schema.MarksSchema,
  };

  const tap = z.strictObject(fields);
  const body = z.strictObject({ ...fields, ...schema.AvatarShape });

  const openStage: Entries['open-stage'] = {
    role: 'opens',
    parseTap(value) {
      const parsed =
        tap.safeParse(value, { jitless: true }).data ??
        body.safeParse(value, { jitless: true }).data;

      return parsed && { run: parsed.run, marks: parsed.marks };
    },
    parseBody: (value) => body.safeParse(value, { jitless: true }).data,
    collectFacts: (_, choice) => [{ kind: 'revealed-node', id: choice.run.nodeID }],
    collectReads(sources, _, choice) {
      const run = choice.run;

      return [run.nodeID, ...collectNeighbours(sources.mapSeed, run.nodeID)].map((id) => ({
        kind: 'node',
        id,
      }));
    },
    completeBody(sources, core, choice) {
      const build = pickBuild(sources.content, core.xp);

      const life = build.lines.reduce(
        (total, line) => (line.stat === 'fight/life' ? total + line.amount : total),
        0,
      );

      return {
        run: choice.run,
        marks: choice.marks,
        build,
        condition: { lifeMilli: Math.max(1000, life) },
      };
    },
    apply(context, core, entry) {
      const run = entry.run;
      const activityID = run.activityID;
      const nodeID = run.nodeID;
      const activity = context.content.activities.find((candidate) => candidate.id === activityID);

      if (!activity) {
        return { kind: 'refused', reason: 'unknown-activity' };
      }

      if (!context.facts.read({ kind: 'revealed-node', id: nodeID })) {
        return { kind: 'refused', reason: 'not-revealed' };
      }

      const key = { kind: 'node', id: nodeID } as const;
      const record = parseNodeRecord(context.records.read(key));

      if (
        nodeID !== '0_0' &&
        !record.isCleared &&
        !collectNeighbours(context.mapSeed, nodeID).some(
          (id) => parseNodeRecord(context.records.read({ kind: 'node', id })).isCleared,
        )
      ) {
        return { kind: 'refused', reason: 'not-reachable' };
      }

      if (formatBuild(entry) !== formatBuild(openStage.completeBody(context, core, entry))) {
        return { kind: 'refused', reason: 'build-differs' };
      }

      const place = {
        avatarID: context.avatarID,
        nodeID,
        startNumber: record.starts,
        stageNumber: 0,
      };

      const input = buildStageInput(context, place, entry);
      const playedMs = activity.startCostMs;

      const openStageState = {
        id: formatStageID(nodeID, place.startNumber, place.stageNumber),
        place,
        version: context.version,
        activityID,
        input,
        marks: entry.marks,
      };

      return {
        kind: 'applied',
        core: { ...core, playedMs: addCounter(core.playedMs, playedMs), openStage: openStageState },
        puts: [{ key, value: { ...record, starts: addCounter(record.starts, 1) } }],
        pay: null,
        playedMs,
      };
    },
  };

  return openStage;
}

function formatBuild(entry: OpenStageBody) {
  const build = entry.build;

  return stringifyCanonical({
    build: {
      level: build.level,
      lines: build.lines.map((line) => ({ stat: line.stat, amount: line.amount })),
      skills: build.skills.map((skill) => ({
        id: skill.id,
        attackMs: skill.attackMs,
        damageMilli: skill.damageMilli,
      })),
    },
    condition: { ...entry.condition },
  });
}
