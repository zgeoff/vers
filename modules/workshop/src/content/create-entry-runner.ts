import { buildEntry, formatStageID, hashFact } from '@vers/chain';
import type { Entry, Stated } from '@vers/chain';
import type { ApplyInput, AvatarCore, ContentDocument, RuleAnswer, Rules } from '@vers/rules';
import { isJson, resolveThreshold } from '@vers/rules/workshop';
import { getDifficulty } from '@vers/worldmap';
import invariant from 'tiny-invariant';

interface Run {
  readonly activity: string;
  readonly poolIndex: number;
  readonly difficulty: number;
}

const avatarID = 'workshop-avatar';
const historyID = 'workshop-history';
const mapSeed = 0;
const version = 1;

// Plays a fight as a device does, through the entry that starts it and the one that ends it. Each run
// answers why the rules refused it, or null. An entry that is too large to send throws.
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
    body: { run: { kind: 'start', nodeID, activityID: run.activity }, marks },
  };

  const closing = {
    kind: 'close-stage',
    body: {
      stageID: formatStageID(nodeID, 0, 0),
      lastStepID: null,
      end: 'ended',
      atMs: content.activities.find((entry) => entry.id === run.activity)?.maximumMs ?? 0,
    },
  };

  const runEntries = (seed: string): string | null => {
    const fact = { kind: 'revealed-node', id: nodeID, contentsRoll: run.poolIndex, seed } as const;

    const context: ApplyInput = {
      avatarID,
      version,
      mapSeed,
      content,
      stage: null,

      // a cleared node is within reach, however far out it is
      records: { read: () => ({ shape: core.shape, starts: 0, isCleared: true }) },
      facts: { read: () => fact },
    };

    const completed = rules.completeDraft(context, core, opening);
    const opened = rules.applyEntry(context, core, completed);

    if (opened.kind === 'refused') {
      return opened.reason;
    }

    const envelope = { avatarID, historyID, version, deviceAtMs: 0 };

    const entry = buildEntry({
      ...envelope,
      ...completed,
      role: 'opens',
      previousID: historyID,
      facts: [{ id: `${fact.kind}:${fact.id}`, hash: hashFact(fact) }],
      ...pickResult(opened),
    });

    const closed = rules.applyEntry(context, opened.core, closing);

    if (closed.kind === 'refused') {
      return closed.reason;
    }

    buildEntry({
      ...envelope,
      ...closing,
      role: 'closes',
      previousID: entry.id,
      facts: [],
      ...pickResult(closed),
    });

    return null;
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
