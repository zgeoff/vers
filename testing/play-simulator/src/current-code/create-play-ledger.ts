import type { CheckpointBatchEntry } from '@vers/contract-activity';
import { ActivityCheckpointType, isTerminalCheckpointType } from '@vers/idle-core';
import { z } from 'zod';
import type { DeviceName, PlayRecord } from '../types';
import { buildStepKey } from './build-step-key';

const EarnedPayloadSchema = z.object({
  time: z.number(),
  rewards: z.object({ xp: z.number() }),
  rewardSlots: z.array(z.unknown()),
  type: z.string(),
});

type PlayStep = Pick<CheckpointBatchEntry, 'hash' | 'payload' | 'version'>;

interface StoredStep {
  readonly key: string;
  readonly payload: unknown;
}

export interface PlayLedger {
  readonly readRecord: (
    readStoredSteps: () => Promise<ReadonlyArray<StoredStep>>,
  ) => Promise<PlayRecord>;
  readonly recordContinued: (fightID: string, nextFightID: string) => void;
  readonly recordDelivered: (fightID: string, steps: ReadonlyArray<PlayStep>) => void;
  readonly recordFight: (fightID: string, place: string) => void;
  readonly recordGivenUp: (device: DeviceName) => void;
  readonly recordSaved: (device: DeviceName, fightID: string, step: PlayStep) => void;
  readonly recordUnclear: (fightID: string, steps: ReadonlyArray<PlayStep>) => void;
}

interface LedgerStep {
  readonly fightID: string;
  readonly items: number;
  readonly timeMs: number;
  readonly type: string;
  readonly version: number;
  readonly xp: number;
}

const FAILED_TYPE: string = ActivityCheckpointType.Failed;

// What the devices saved and what the game took, seen from the two edges of the client: the storage
// it writes to and the requests it sends. It never reads how the game judged a fight.
export function createPlayLedger(): PlayLedger {
  const steps = new Map<string, LedgerStep>();
  const places = new Map<string, string>();
  const savedBy = new Map<string, DeviceName>();
  const delivered = new Set<string>();
  const unclear = new Set<string>();

  const recordStep = (fightID: string, step: PlayStep): string => {
    const key = buildStepKey(fightID, step.hash);

    if (steps.has(key)) {
      return key;
    }

    const payload = EarnedPayloadSchema.parse(step.payload);

    steps.set(key, {
      fightID,
      items: payload.rewardSlots.length,
      timeMs: payload.time,
      type: payload.type,
      version: step.version,
      xp: payload.rewards.xp,
    });

    return key;
  };

  return {
    readRecord: async (readStoredSteps) => {
      const rows = await readStoredSteps();

      const inGame = new Set(rows.map((row) => row.key));
      const stored = new Set([...unclear].filter((key) => inGame.has(key)));

      const taken = [...steps].filter(([key]) => delivered.has(key) || stored.has(key));
      const missing = [...savedBy.keys()].filter((key) => !delivered.has(key) && !stored.has(key));

      const kept = [
        ...taken.map(([, step]) => step),
        ...missing.flatMap((key) => steps.get(key) ?? []),
      ];

      return {
        ...buildEarnings(
          taken.map(([, step]) => step),
          places,
        ),
        keptPlayMs: getPlayMs(kept),
        lostFights: kept.filter((step) => step.type === FAILED_TYPE).length,
        missingFights: [...new Set(missing.map((key) => steps.get(key)?.fightID ?? key))],
        unplayedSteps: rows.filter((row) => !isStepPlayed(row.payload, steps.get(row.key))).length,
      };
    },
    recordContinued: (fightID, nextFightID) => {
      const place = places.get(fightID);

      if (place !== undefined) {
        places.set(nextFightID, place);
      }
    },
    recordDelivered: (fightID, deliveredSteps) => {
      for (const step of deliveredSteps) {
        delivered.add(recordStep(fightID, step));
      }
    },
    recordFight: (fightID, place) => {
      places.set(fightID, place);
    },
    recordGivenUp: (device) => {
      for (const [key, owner] of savedBy) {
        if (owner === device && !delivered.has(key)) {
          savedBy.delete(key);
        }
      }
    },
    recordSaved: (device, fightID, step) => {
      savedBy.set(recordStep(fightID, step), device);
    },
    recordUnclear: (fightID, unclearSteps) => {
      for (const step of unclearSteps) {
        unclear.add(recordStep(fightID, step));
      }
    },
  };
}

const COMPLETED_TYPE: string = ActivityCheckpointType.Completed;

function buildEarnings(
  taken: ReadonlyArray<LedgerStep>,
  places: ReadonlyMap<string, string>,
): Omit<PlayRecord, 'keptPlayMs' | 'lostFights' | 'missingFights' | 'unplayedSteps'> {
  const clears = new Set<string>();

  let wins = 0;
  const fights = Map.groupBy(taken, (step) => step.fightID);
  let xp = 0;

  // the map keeps the order the fights were first seen in, which is the order they were played: a
  // loss stops at zero XP, so the order decides the total
  for (const [fightID, fight] of fights) {
    const last = fight.toSorted((left, right) => left.version - right.version).at(-1);

    // the step that ends a fight carries the fight's whole total, and every other step its own gain
    const total =
      last !== undefined && isTerminalCheckpointType(last.type)
        ? last.xp
        : fight.reduce((sum, step) => sum + step.xp, 0);

    xp = Math.max(0, xp + total);

    if (last?.type === COMPLETED_TYPE) {
      wins += 1;

      clears.add(places.get(fightID) ?? 'unknown');
    }
  }

  return {
    deliveredClears: [...clears].toSorted(),
    deliveredFights: fights.size,
    deliveredItems: taken.reduce((sum, step) => sum + step.items, 0),
    deliveredPlayMs: getPlayMs(taken),
    deliveredWins: wins,
    deliveredXP: xp,
  };
}

// each step carries the time its fight had run for, so the latest one covers the fight
function getPlayMs(kept: ReadonlyArray<LedgerStep>): number {
  const fights = Map.groupBy(kept, (step) => step.fightID);

  return [...fights.values()].reduce(
    (sum, fight) => sum + Math.max(...fight.map((step) => step.timeMs)),
    0,
  );
}

// a step's hash leaves out what the step earned, so a false claim can sit under the hash of a step
// that was played
function isStepPlayed(payload: unknown, played: LedgerStep | undefined): boolean {
  const stored = EarnedPayloadSchema.safeParse(payload);

  return (
    stored.success &&
    stored.data.rewards.xp === played?.xp &&
    stored.data.rewardSlots.length === played.items &&
    stored.data.time === played.timeMs &&
    stored.data.type === played.type
  );
}
