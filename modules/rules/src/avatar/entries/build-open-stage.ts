import { stringifyCanonical } from '@vers/canonical-json';
import { formatStageID } from '@vers/chain';
import { isNodeSelectable } from '@vers/worldmap';
import { z } from 'zod/mini';
import { collectWornIDs } from '../collect-worn-ids';
import { buildStageInput } from '../map/build-stage-input';
import { collectNeighbours } from '../map/collect-neighbours';
import { parseBuildRecord } from '../parse-build-record';
import { parseNodeRecord } from '../parse-node-record';
import type {
  AvatarCore,
  Entries,
  OpenStageBody,
  OpenStageTap,
  RuleContext,
  Slot,
  WearFact,
  WornItems,
} from '../types';
import { addCounter } from './add-counter';
import { buildSchemas } from './build-schemas';
import { buildStartingAvatar } from './build-starting-avatar';

export function buildOpenStage(): Entries['open-stage'] {
  const buildKey = { kind: 'build', id: 'build' } as const;
  const schema = buildSchemas();

  const fields = {
    run: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('start'),
        activityID: schema.IDSchema,
        nodeID: schema.NodeSchema,
      }),
      z.strictObject({ kind: z.literal('next') }),
    ]),
    marks: schema.MarksSchema,
    worn: schema.WornSchema,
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
    collectFacts(core, choice) {
      const stage = pickStage(core, choice.run);

      return stage
        ? [
            { kind: 'revealed-node', id: stage.nodeID },
            ...collectWornIDs(choice.worn).map((id) => ({ kind: 'wear', id }) as const),
          ]
        : [];
    },
    collectReads(sources, core, choice) {
      const stage = pickStage(core, choice.run);

      const nodes = stage
        ? [stage.nodeID, ...collectNeighbours(sources.mapSeed, stage.nodeID)].map(
            (id) => ({ kind: 'node', id }) as const,
          )
        : [];

      return [buildKey, ...nodes];
    },
    completeBody(context, core, choice) {
      const lines = new Map(
        collectFilled(context, choice.worn).map((filled) => [filled.slot, filled.fact.lines]),
      );

      const skillID = parseBuildRecord(context.records.read(buildKey)).skillID;

      return {
        ...pickTap(choice),
        ...buildStartingAvatar(context.content, core.xp, { lines, skillID }),
      };
    },
    apply(context, core, entry) {
      const stage = pickStage(core, entry.run);

      // a next stage while no run waits for one
      if (!stage) {
        return { kind: 'refused', reason: 'run-at-break' };
      }

      const activityID = stage.activityID;
      const nodeID = stage.nodeID;
      const activity = context.content.activities.find((candidate) => candidate.id === activityID);

      if (!activity?.stages[stage.stageNumber]) {
        return { kind: 'refused', reason: 'unknown-activity' };
      }

      const named = [
        { kind: 'revealed-node', id: nodeID } as const,
        ...collectWornIDs(entry.worn).map((id) => ({ kind: 'wear', id }) as const),
      ];

      if (!named.every((fact) => context.facts.read(fact))) {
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

      const isStart = entry.run.kind === 'start';

      if (isStart && core.runBreak) {
        return { kind: 'refused', reason: 'run-at-break' };
      }

      const build = parseBuildRecord(context.records.read(buildKey));

      if (
        stringifyCanonical(entry.worn) !== stringifyCanonical(build.worn) ||
        formatBuild(entry) !== formatBuild(openStage.completeBody(context, core, entry))
      ) {
        return { kind: 'refused', reason: 'build-differs' };
      }

      const place = {
        avatarID: context.avatarID,
        nodeID,

        // no start can come between two stages, so the last one counted is this run's
        startNumber: isStart ? record.starts : record.starts - 1,
        stageNumber: stage.stageNumber,
      };

      const input = buildStageInput(context, place, {
        activityID,
        build: entry.build,
        condition: entry.condition,
      });

      const playedMs = activity.startCostMs;
      const filled = collectFilled(context, entry.worn);

      // an item whose slot is gone, or no longer takes its class, comes off as the fight starts
      const freed =
        filled.length === Object.keys(build.worn).length
          ? []
          : [
              {
                key: buildKey,
                value: {
                  ...build,
                  worn: Object.fromEntries(filled.map((item) => [item.slot, item.fact.id])),
                },
              },
            ];

      const counted = isStart
        ? [{ key, value: { ...record, starts: addCounter(record.starts, 1) } }]
        : [];

      const openStageState = {
        id: formatStageID(nodeID, place.startNumber, place.stageNumber),
        place,
        version: context.version,
        activityID,
        input,
        marks: entry.marks,
        worn: filled.map((item) => ({ itemID: item.fact.id, class: item.fact.class })),
      };

      return {
        kind: 'applied',
        core: {
          ...core,
          playedMs: addCounter(core.playedMs, playedMs),
          openStage: openStageState,
          runBreak: null,
        },
        puts: [...counted, ...freed],
        pay: null,
        playedMs,
      };
    },
  };

  return openStage;
}

function pickTap(value: OpenStageTap): OpenStageTap {
  return { run: value.run, marks: value.marks, worn: value.worn };
}

interface NamedStage {
  readonly activityID: string;
  readonly nodeID: string;
  readonly stageNumber: number;
}

// null for a next stage while no run is at a break
function pickStage(core: AvatarCore, run: OpenStageTap['run']): NamedStage | null {
  if (run.kind === 'start') {
    return { activityID: run.activityID, nodeID: run.nodeID, stageNumber: 0 };
  }

  const waiting = core.runBreak;

  return (
    waiting && {
      activityID: waiting.activityID,
      nodeID: waiting.nodeID,
      stageNumber: waiting.nextStage,
    }
  );
}

interface FilledSlot {
  readonly slot: Slot;
  readonly fact: WearFact;
}

// The worn items that count in this content, in the order of its slots.
function collectFilled(
  context: Pick<RuleContext, 'content' | 'facts'>,
  worn: WornItems,
): ReadonlyArray<FilledSlot> {
  const items = new Map(Object.entries(worn));

  return context.content.gear.slots.flatMap((slot) => {
    const itemID = items.get(slot.id);

    const fact =
      itemID === undefined ? undefined : context.facts.read({ kind: 'wear', id: itemID });

    return fact?.kind === 'wear' && slot.takes.includes(fact.class)
      ? [{ slot: slot.id, fact }]
      : [];
  });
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
        leastMilli: skill.leastMilli,
        mostMilli: skill.mostMilli,
      })),
    },
    condition: { ...entry.condition },
  });
}
