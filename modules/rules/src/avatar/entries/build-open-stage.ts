import { stringifyCanonical } from '@vers/canonical-json';
import { formatStageID } from '@vers/chain';
import { isNodeSelectable } from '@vers/worldmap';
import { z } from 'zod/mini';
import { SLOTS } from '../constants';
import { buildStageInput } from '../map/build-stage-input';
import { collectNeighbours } from '../map/collect-neighbours';
import { parseBuildRecord } from '../parse-build-record';
import { parseNodeRecord } from '../parse-node-record';
import type {
  BuildRecord,
  Entries,
  FactReader,
  OpenStageBody,
  OpenStageTap,
  Slot,
  WearFact,
} from '../types';
import { addCounter } from './add-counter';
import { buildSchemas } from './build-schemas';
import { buildStartingAvatar } from './build-starting-avatar';

export function buildOpenStage(): Entries['open-stage'] {
  const buildKey = { kind: 'build', id: 'build' } as const;
  const schema = buildSchemas();

  const fields = {
    run: z.strictObject({
      kind: z.literal('start'),
      activityID: schema.IDSchema,
      nodeID: schema.NodeSchema,
    }),
    marks: schema.MarksSchema,
    weapon: z.nullable(schema.ItemIDSchema),
    'body-armour': z.nullable(schema.ItemIDSchema),
  };

  const tap = z.strictObject(fields);
  const body = z.strictObject({ ...fields, ...schema.AvatarShape });

  const openStage: Entries['open-stage'] = {
    role: 'opens',
    parseTap(value) {
      const parsed =
        tap.safeParse(value, { jitless: true }).data ??
        body.safeParse(value, { jitless: true }).data;

      return parsed && pickTap(parsed);
    },
    parseBody: (value) => body.safeParse(value, { jitless: true }).data,
    collectFacts: (_, choice) => [
      { kind: 'revealed-node', id: choice.run.nodeID },
      ...collectItemIDs(choice).map((id) => ({ kind: 'wear', id }) as const),
    ],
    collectReads(sources, _, choice) {
      const run = choice.run;

      const nodes = [run.nodeID, ...collectNeighbours(sources.mapSeed, run.nodeID)].map(
        (id) => ({ kind: 'node', id }) as const,
      );

      return [buildKey, ...nodes];
    },
    completeBody(context, core, choice) {
      const lines = {
        weapon: findWorn(context.facts, choice.weapon)?.lines ?? null,
        'body-armour': findWorn(context.facts, choice['body-armour'])?.lines ?? null,
      };

      const skillID = parseBuildRecord(context.records.read(buildKey)).skillID;

      return {
        ...pickTap(choice),
        ...buildStartingAvatar(context.content, core.xp, { lines, skillID }),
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

      const worn = collectItemIDs(entry).flatMap((id) => findWorn(context.facts, id) ?? []);

      if (
        !context.facts.read({ kind: 'revealed-node', id: nodeID }) ||
        worn.length < collectItemIDs(entry).length
      ) {
        return { kind: 'refused', reason: 'not-revealed' };
      }

      const key = { kind: 'node', id: nodeID } as const;
      const record = parseNodeRecord(context.records.read(key));

      const cleared = [nodeID, ...collectNeighbours(context.mapSeed, nodeID)].filter(
        (id) => parseNodeRecord(context.records.read({ kind: 'node', id })).isCleared,
      );

      if (!isNodeSelectable(context.mapSeed, new Set(cleared), nodeID)) {
        return { kind: 'refused', reason: 'not-reachable' };
      }

      if (
        !hasSameItems(entry, parseBuildRecord(context.records.read(buildKey))) ||
        formatBuild(entry) !== formatBuild(openStage.completeBody(context, core, entry))
      ) {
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
        worn: worn.map((fact) => ({ itemID: fact.id, class: fact.class })),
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

function pickTap(value: OpenStageTap): OpenStageTap {
  return {
    run: value.run,
    marks: value.marks,
    weapon: value.weapon,
    'body-armour': value['body-armour'],
  };
}

function collectItemIDs(worn: Readonly<Record<Slot, string | null>>) {
  return [...new Set(SLOTS.flatMap((slot) => worn[slot] ?? []))];
}

function findWorn(facts: FactReader, itemID: string | null): WearFact | undefined {
  const fact = itemID === null ? undefined : facts.read({ kind: 'wear', id: itemID });

  return fact?.kind === 'wear' ? fact : undefined;
}

function hasSameItems(tap: OpenStageTap, record: BuildRecord) {
  return SLOTS.every((slot) => tap[slot] === record[slot]);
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
