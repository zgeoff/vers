import { formatStageID } from '@vers/chain';
import type { ApplyInput, AvatarCore, ContentDocument, Rules } from '@vers/rules';
import { getDifficulty } from '@vers/worldmap';
import invariant from 'tiny-invariant';
import type { WornFact } from './types';

interface Start {
  readonly activity: string;

  // of the activity's run, from 1
  readonly stage: number;
  readonly poolIndex: number;
  readonly difficulty: number;
  readonly xp: number;
  readonly marks: ReadonlyArray<{ readonly name: string; readonly grantID: string }>;
  readonly worn: ReadonlyArray<WornFact>;
}

// as long as the values in a player's entry, because the check measures each entry
const avatarID = 'a'.repeat(32);
const version = 1_000_000;
const mapSeed = 0;

// for the parts that hold for every fight of the place
const FIRST_SEED = '0'.repeat(32);

// Starts the fights of a place, each through the entry that a device writes. Gives the draft of the
// entry that ends it, too.
export function createFightOpener(rules: Rules, content: ContentDocument, start: Start) {
  const difficulty = start.difficulty;
  const nodeID = `${difficulty}_0`;

  invariant(getDifficulty(difficulty, 0) === difficulty, 'Expected a node this far out');

  const activityID = start.activity;
  const stageNumber = start.stage - 1;
  const isFirst = stageNumber === 0;

  // a later stage opens at the break that the one before it left
  const core: AvatarCore = {
    ...rules.createCore(),
    xp: start.xp,
    runBreak: isFirst ? null : { activityID, nodeID, nextStage: stageNumber },
  };

  const worn = Object.fromEntries(start.worn.map((item) => [item.slot, item.fact.id]));

  const buildFact = (seed: string) =>
    ({ kind: 'revealed-node', id: nodeID, contentsRoll: start.poolIndex, seed }) as const;

  const buildContext = (fact: ReturnType<typeof buildFact>): ApplyInput => ({
    avatarID,
    version,
    mapSeed,
    content,
    stage: null,

    // a cleared node is within reach, however far out it is
    records: {
      read: (key) =>
        key.kind === 'node'
          ? { shape: core.shape, starts: isFirst ? 0 : 1, isCleared: true }
          : { shape: core.shape, worn, skillID: null },
    },
    facts: {
      read: (key) =>
        key.kind === 'wear' ? start.worn.find((item) => item.fact.id === key.id)?.fact : fact,
    },
  });

  // the avatar that a start holds is the same for every seed, and the rules refuse one that isn't
  const draft = rules.completeDraft(buildContext(buildFact(FIRST_SEED)), core, {
    kind: 'open-stage',
    body: {
      run: isFirst ? { kind: 'start', nodeID, activityID } : { kind: 'next' },
      marks: start.marks.map((mark) => ({ name: mark.name, grantID: mark.grantID })),
      worn,
    },
  });

  return (seed: string) => {
    const fact = buildFact(seed);
    const context = buildContext(fact);
    const answer = rules.applyEntry(context, core, draft);

    if (answer.kind === 'refused') {
      return answer;
    }

    invariant(answer.core.openStage, 'Expected an open fight');

    const input = answer.core.openStage.input;

    const closing = {
      kind: 'close-stage',
      body: {
        stageID: formatStageID(nodeID, 0, stageNumber),
        lastStepID: null,
        end: 'ended',
        atMs: input.maximumMs,
      },
    };

    return { kind: 'opened', context, fact, draft, answer, input, closing } as const;
  };
}
