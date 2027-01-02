import { isJson } from '@vers/canonical-json';
import { buildEntry, hashFact } from '@vers/chain';
import type { Entry, Stated } from '@vers/chain';
import type { StageOutcome } from '@vers/fight';
import type { ContentDocument, RuleAnswer, Rules } from '@vers/rules';
import { resolveThreshold } from '@vers/rules/tools';
import invariant from 'tiny-invariant';
import { areEnemiesAlive } from './are-enemies-alive';
import { createFightOpener } from './create-fight-opener';

interface Run {
  readonly activity: string;
  readonly stage: number;
  readonly poolIndex: number;
  readonly difficulty: number;
}

type EntryRun =
  | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'played'; readonly cause: StageOutcome['cause'] };

// as long as the values in a player's entry, because the check measures each entry
const historyID = 'b'.repeat(32);
const lastEntryID = 'c'.repeat(64);
const deviceAtMs = 1_800_000_000_000;

// Plays a fight as a device does, through the entry that starts it and the one that ends it. An
// entry that is too large to send throws.
export function createEntryRunner(rules: Rules, content: ContentDocument, run: Run) {
  const start = resolveThreshold(run.difficulty, rules);
  const next = resolveThreshold(run.difficulty + 1, rules);

  invariant(start !== undefined && next !== undefined, 'Expected XP for the level');

  const xp = Math.floor((start + next) / 2);
  const marks = collectMarks(content);
  const openFight = createFightOpener(rules, content, { ...run, xp, marks, worn: [] });

  const runEntries = (seed: string): EntryRun => {
    const opened = openFight(seed);

    if (opened.kind === 'refused') {
      return opened;
    }

    const context = opened.context;
    const fact = opened.fact;
    const input = opened.input;
    const closing = opened.closing;

    const envelope = {
      avatarID: context.avatarID,
      version: context.version,
      historyID,
      deviceAtMs,
    };

    const entry = buildEntry({
      ...envelope,
      ...opened.draft,
      role: 'opens',
      previousID: lastEntryID,
      facts: [{ id: `${fact.kind}:${fact.id}`, hash: hashFact(fact) }],
      ...pickResult(opened.answer),
    });

    if (!areEnemiesAlive(input.encounter)) {
      return { kind: 'refused', reason: 'an enemy has under one point of life' };
    }

    const stage = rules.createStage(input);

    stage.advance(input.maximumMs);

    const closed = rules.applyEntry({ ...context, stage }, opened.answer.core, closing);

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
