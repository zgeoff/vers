import { buildEntry, formatStageID, hashFact } from '@vers/chain';
import type { Entry, Stated } from '@vers/chain';
import type { StageInput, StageOutcome } from '@vers/fight';
import type { ApplyInput, AvatarCore, ContentDocument, RuleAnswer, Rules } from '@vers/rules';
import { isJson } from '@vers/rules/contract';
import { resolveThreshold } from '@vers/rules/tools';
import { getDifficulty } from '@vers/worldmap';
import invariant from 'tiny-invariant';

interface Run {
  readonly activity: string;
  readonly poolIndex: number;
  readonly difficulty: number;
}

type EntryRun =
  | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'played'; readonly cause: StageOutcome['cause'] };

// as long as the values in a player's entry, because the check measures each entry
const avatarID = 'a'.repeat(32);
const historyID = 'b'.repeat(32);
const lastEntryID = 'c'.repeat(64);
const version = 1_000_000;
const deviceAtMs = 1_800_000_000_000;
const mapSeed = 0;

// Plays a fight as a device does, through the entry that starts it and the one that ends it. An
// entry that is too large to send throws.
export function createEntryRunner(rules: Rules, content: ContentDocument, run: Run) {
  const nodeID = `${run.difficulty}_0`;

  invariant(getDifficulty(run.difficulty, 0) === run.difficulty, 'Expected a node this far out');

  const start = resolveThreshold(run.difficulty, rules);
  const next = resolveThreshold(run.difficulty + 1, rules);

  invariant(start !== undefined && next !== undefined, 'Expected XP for the level');

  const core: AvatarCore = { ...rules.createCore(), xp: Math.floor((start + next) / 2) };
  const marks = collectMarks(content);

  const opening = {
    kind: 'open-stage',
    body: {
      run: { kind: 'start', nodeID, activityID: run.activity },
      marks,
      weapon: null,
      'body-armour': null,
    },
  };

  const maximumMs = content.activities.find((entry) => entry.id === run.activity)?.maximumMs ?? 0;

  const closing = {
    kind: 'close-stage',
    body: {
      stageID: formatStageID(nodeID, 0, 0),
      lastStepID: null,
      end: 'ended',
      atMs: maximumMs,
    },
  };

  const runEntries = (seed: string): EntryRun => {
    const fact = { kind: 'revealed-node', id: nodeID, contentsRoll: run.poolIndex, seed } as const;

    const context: ApplyInput = {
      avatarID,
      version,
      mapSeed,
      content,
      stage: null,

      // a cleared node is within reach, however far out it is
      records: {
        read: (key) =>
          key.kind === 'node' ? { shape: core.shape, starts: 0, isCleared: true } : undefined,
      },
      facts: { read: () => fact },
    };

    const completed = rules.completeDraft(context, core, opening);
    const opened = rules.applyEntry(context, core, completed);

    if (opened.kind === 'refused') {
      return opened;
    }

    const envelope = { avatarID, historyID, version, deviceAtMs };

    const entry = buildEntry({
      ...envelope,
      ...completed,
      role: 'opens',
      previousID: lastEntryID,
      facts: [{ id: `${fact.kind}:${fact.id}`, hash: hashFact(fact) }],
      ...pickResult(opened),
    });

    invariant(opened.core.openStage, 'Expected an open fight');

    const input = opened.core.openStage.input;

    if (!areEnemiesAlive(input)) {
      return { kind: 'refused', reason: 'an enemy has under one point of life' };
    }

    const stage = rules.createStage(input);

    stage.advance(maximumMs);

    const closed = rules.applyEntry({ ...context, stage }, opened.core, closing);

    if (closed.kind === 'refused') {
      return closed;
    }

    buildEntry({
      ...envelope,
      ...closing,
      role: 'closes',
      previousID: entry.id,
      facts: [],
      ...pickResult(closed),
    });

    return { kind: 'played', cause: stage.readOutcome().cause };
  };

  return runEntries;
}

// an opening entry is largest when the avatar holds every mark that a drop asks for
function collectMarks(content: ContentDocument) {
  const names = content.drops.flatMap((group) => group.gives.flatMap((line) => line.needs ?? []));

  return [...new Set(names)].toSorted().map((name) => ({ name, grantID: '0'.repeat(32) }));
}

type Applied = Extract<RuleAnswer, { kind: 'applied' }>;

function pickResult(answer: Applied): Pick<Entry, 'playedMs' | 'stated'> {
  const stated: unknown = {
    core: answer.core,
    pay: answer.pay,
    puts: answer.puts.map((put) => ({ key: { ...put.key }, value: put.value })),
  };

  invariant(isStated(stated), 'Expected JSON state');

  return { playedMs: answer.playedMs, stated };
}

function isStated(value: unknown): value is Stated {
  return (
    typeof value === 'object' &&
    value !== null &&
    'core' in value &&
    'pay' in value &&
    'puts' in value &&
    Array.isArray(value.puts) &&
    isJson(value)
  );
}

// The engine lifts any enemy to one point of life, which hides a mistake in the numbers.
function areEnemiesAlive(input: StageInput) {
  const encounter = input.encounter;
  const enemies = encounter.kind === 'waves' ? encounter.waves.flat() : encounter.enemies;

  return enemies.every((enemy) => {
    const lifeMilli = enemy.lines.reduce(
      (sum, line) => (line.stat === 'fight/life' ? sum + line.amount : sum),
      0,
    );

    return lifeMilli >= 1000;
  });
}
