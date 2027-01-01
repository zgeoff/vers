import { formatStageID } from '@vers/chain';
import type { ApplyInput, AvatarCore, ContentDocument, Rules } from '@vers/rules';
import { getDifficulty } from '@vers/worldmap';
import invariant from 'tiny-invariant';
import type { WornFact } from './types';

interface Start {
  readonly activity: string;
  readonly poolIndex: number;
  readonly difficulty: number;
  readonly xp: number;
  readonly marks: ReadonlyArray<{ readonly name: string; readonly grantID: string }>;
  readonly worn: ReadonlyArray<WornFact>;
  readonly seed: string;
}

// as long as the values in a player's entry, because the check measures each entry
const avatarID = 'a'.repeat(32);
const version = 1_000_000;
const mapSeed = 0;

// Starts a fight through the entry that a device writes. Gives the draft of the entry that ends it,
// too.
export function openFight(rules: Rules, content: ContentDocument, start: Start) {
  const difficulty = start.difficulty;
  const nodeID = `${difficulty}_0`;

  invariant(getDifficulty(difficulty, 0) === difficulty, 'Expected a node this far out');

  const core: AvatarCore = { ...rules.createCore(), xp: start.xp };

  const fact = {
    kind: 'revealed-node',
    id: nodeID,
    contentsRoll: start.poolIndex,
    seed: start.seed,
  } as const;

  const worn = Object.fromEntries(start.worn.map((item) => [item.slot, item.fact.id]));

  const context: ApplyInput = {
    avatarID,
    version,
    mapSeed,
    content,
    stage: null,

    // a cleared node is within reach, however far out it is
    records: {
      read: (key) =>
        key.kind === 'node'
          ? { shape: core.shape, starts: 0, isCleared: true }
          : { shape: core.shape, worn, skillID: null },
    },
    facts: {
      read: (key) =>
        key.kind === 'wear' ? start.worn.find((item) => item.fact.id === key.id)?.fact : fact,
    },
  };

  const draft = rules.completeDraft(context, core, {
    kind: 'open-stage',
    body: {
      run: { kind: 'start', nodeID, activityID: start.activity },
      marks: start.marks.map((mark) => ({ name: mark.name, grantID: mark.grantID })),
      worn,
    },
  });

  const answer = rules.applyEntry(context, core, draft);

  if (answer.kind === 'refused') {
    return answer;
  }

  invariant(answer.core.openStage, 'Expected an open fight');

  const input = answer.core.openStage.input;

  const closing = {
    kind: 'close-stage',
    body: {
      stageID: formatStageID(nodeID, 0, 0),
      lastStepID: null,
      end: 'ended',
      atMs: input.maximumMs,
    },
  };

  return { kind: 'opened', context, fact, draft, answer, input, closing } as const;
}
