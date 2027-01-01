import { expect, test } from 'bun:test';
import invariant from 'tiny-invariant';
import { buildExampleFight, createStage, defineEffect } from '../../index';
import type { EncounterDefinition, FightMoment, Skill, StageInput } from '../../types';

type Arrivals = Extract<EncounterDefinition, { kind: 'arrivals' }>;

function setupTest() {
  const wolf = { kind: 'wolf', lines: [] };

  const input = buildExampleFight({
    name: 'wolves',
    avatar: [],
    encounter: {
      kind: 'arrivals',
      groups: [[wolf], [wolf], [wolf]],
      everyMs: 1700,
      lastsMs: 4500,
    },
  }).input;

  const buildInput = (change: Partial<Arrivals>, skills?: ReadonlyArray<Skill>): StageInput => {
    const [avatar] = input.avatars;

    invariant(avatar && input.encounter.kind === 'arrivals');

    return {
      ...input,
      avatars: [{ ...avatar, build: { ...avatar.build, skills: skills ?? avatar.build.skills } }],
      encounter: { ...input.encounter, ...change },
    };
  };

  const moments: Array<FightMoment> = [];

  const options = {
    onMoment: (moment: FightMoment) => {
      moments.push(moment);
    },
  };

  return { buildInput, moments, options };
}

test('it sends the next wolf on time while the last one lives, and wins when the time runs out', () => {
  const ctx = setupTest();
  const stage = createStage([], ctx.buildInput({}), ctx.options);
  const steps = stage.advance(20_000);

  expect({
    arrivals: ctx.moments
      .filter((moment) => moment.kind === 'enemies-arrived')
      .map((moment) => [moment.group, moment.atUs]),
    steps: steps.map((step) => step.atMs),
    outcome: stage.readOutcome(),
  }).toStrictEqual({
    arrivals: [
      [0, 0],
      [1, 1_700_000],
      [2, 3_400_000],
    ],
    steps: [1700, 3400, 4500],
    outcome: { atMs: 4500, end: 'won', cause: null, total: { xp: 0, drops: [], figures: [] } },
  });
});

test('it says how long the avatar held out once it has won, and counts the wolves that still live', () => {
  const ctx = setupTest();
  const stage = createStage([], ctx.buildInput({}));

  stage.advance(4500);

  expect(stage.readSnapshot().encounter).toStrictEqual({
    progress: '0 s left',
    enemiesLeft: 3,
    win: 'You held out for 4 s',
  });
});

test('it starts only the new wolf, and leaves the others their place in their attack', () => {
  const ctx = setupTest();
  const stage = createStage([], ctx.buildInput({}));

  stage.advance(1700);

  expect(
    stage.readSnapshot().fighters.map((fighter) => [fighter.id, fighter.next.readyAtMs]),
  ).toStrictEqual([
    ['avatar-0', 2000],
    ['group-0-enemy-0', 2000],
    ['group-1-enemy-0', 2700],
  ]);
});

test('it restarts the avatar when a wolf arrives and no other was living', () => {
  const ctx = setupTest();

  const stage = createStage(
    [],
    ctx.buildInput({}, [
      { id: 'strike', leastMilli: 100_000, mostMilli: 100_000, attackMs: 1000 },
      { id: 'wait', leastMilli: 0, mostMilli: 0, attackMs: 600 },
    ]),
  );

  stage.advance(1700);

  const fighter = { level: 1, lifeMilli: 100_000, maxLifeMilli: 100_000, effects: [] };

  expect(stage.readSnapshot()).toStrictEqual({
    atMs: 1700,
    encounter: { progress: '3 s left', enemiesLeft: 2, win: null },
    total: {
      xp: 1,
      drops: [{ enemy: 'wolf', count: 1 }],
      figures: [{ name: 'fight/kills', subject: 'wolf', amount: 1 }],
    },
    fighters: [
      {
        ...fighter,
        id: 'avatar-0',
        kind: 'avatar',
        next: { skillID: 'strike', progressPerMille: 0, readyAtMs: 2700 },
      },
      {
        ...fighter,
        id: 'group-1-enemy-0',
        kind: 'wolf',
        next: { skillID: 'weapon', progressPerMille: 0, readyAtMs: 2700 },
      },
    ],
  });
});

test('it refuses a saved fight that sends two enemies at once', () => {
  const ctx = setupTest();
  const input = ctx.buildInput({});
  const encounter = { ...input.encounter, groups: [input.encounter.groups.flat()] };

  expect(() => createStage([], { ...input, encounter })).toThrow('Expected one enemy at a time');
});

test('it drops a wolf from the snapshot when it dies after a later one arrived', () => {
  const ctx = setupTest();
  const strike = { id: 'strike', leastMilli: 50_000, mostMilli: 50_000, attackMs: 1000 };
  const stage = createStage([], ctx.buildInput({}, [strike]));

  stage.advance(2100);

  expect(stage.readSnapshot().fighters.map((fighter) => fighter.id)).toStrictEqual([
    'avatar-0',
    'group-1-enemy-0',
  ]);
});

test('it counts a kill that lands at the moment the time runs out', () => {
  const ctx = setupTest();
  const strike = { id: 'strike', leastMilli: 100_000, mostMilli: 100_000, attackMs: 1000 };
  const stage = createStage([], ctx.buildInput({ lastsMs: 1000 }, [strike]));

  stage.advance(2000);

  expect(stage.readOutcome()).toStrictEqual({
    atMs: 1000,
    end: 'won',
    cause: null,
    total: {
      xp: 1,
      drops: [{ enemy: 'wolf', count: 1 }],
      figures: [{ name: 'fight/kills', subject: 'wolf', amount: 1 }],
    },
  });
});

test('it wins before a wound that would kill the avatar just after the time runs out', () => {
  const ctx = setupTest();

  const wound = defineEffect<'fight', null>({
    id: 'fight',
    stats: ['fight/life'],
    start: null,
    react: (state, event, view) => {
      if (event.kind === 'enemies-arrived') {
        return { state, wakeAfterUs: 1_000_000 };
      }

      return event.kind === 'woke'
        ? {
            state,
            moves: [{ kind: 'hurt', by: view.self, to: 'avatar-0', amountMilli: 1_000_000 }],
          }
        : null;
    },
  });

  const stage = createStage([wound], ctx.buildInput({ lastsMs: 1000 }));

  stage.advance(2000);

  expect(stage.readOutcome()).toStrictEqual({
    atMs: 1000,
    end: 'won',
    cause: null,
    total: { xp: 0, drops: [], figures: [] },
  });
});

test('it is a defeat when a blow kills the avatar at the moment the time runs out', () => {
  const ctx = setupTest();
  const input = ctx.buildInput({ lastsMs: 1000 });

  const avatars = input.avatars.map((avatar) => ({
    ...avatar,
    condition: { lifeMilli: 10_000 },
  }));

  const stage = createStage([], { ...input, avatars });

  stage.advance(2000);

  expect(stage.readOutcome()).toStrictEqual({
    atMs: 1000,
    end: 'defeated',
    cause: 'death',
    total: { xp: 0, drops: [], figures: [] },
  });
});

test('it wins when its time is also the longest time of the stage', () => {
  const ctx = setupTest();
  const stage = createStage([], { ...ctx.buildInput({ lastsMs: 900 }), maximumMs: 900 });

  stage.advance(900);

  expect(stage.readOutcome()).toStrictEqual({
    atMs: 900,
    end: 'won',
    cause: null,
    total: { xp: 0, drops: [], figures: [] },
  });
});

test('it still lasts its whole time once every wolf has come and died', () => {
  const ctx = setupTest();
  const strike = { id: 'strike', leastMilli: 100_000, mostMilli: 100_000, attackMs: 1000 };
  const stage = createStage([], ctx.buildInput({}, [strike]), ctx.options);

  stage.advance(20_000);

  expect({
    deaths: ctx.moments.filter((moment) => moment.kind === 'died').map((moment) => moment.atUs),
    atMs: stage.readOutcome().atMs,
  }).toStrictEqual({ deaths: [1_000_000, 2_700_000, 4_400_000], atMs: 4500 });
});

test('it refuses arrivals that last longer than the stage can', () => {
  const ctx = setupTest();

  expect(() => createStage([], { ...ctx.buildInput({}), maximumMs: 4499 })).toThrow();
});

test('it shows a listener when the new wolf strikes', () => {
  const ctx = setupTest();
  const readyAtMs: Array<number | null | undefined> = [];

  const stage = createStage([], ctx.buildInput({}), {
    onMoment: (moment) => {
      if (moment.kind === 'enemies-arrived') {
        readyAtMs.push(stage.readSnapshot().fighters.at(-1)?.next.readyAtMs);
      }
    },
  });

  stage.advance(1700);

  expect(readyAtMs).toStrictEqual([1000, 2700]);
});

test('it plays the same fight however its calls are cut', () => {
  const ctx = setupTest();

  const effect = defineEffect<'fight', number>({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) =>
      event.kind === 'enemies-arrived'
        ? { state: state + view.roll('arrived'), wakeAfterUs: 499_999 }
        : null,
  });

  const plain = createStage([effect], ctx.buildInput({}));
  const steps = plain.advance(4500);
  const cut = createStage([effect], ctx.buildInput({}), ctx.options);

  const sliced = Array.from({ length: 4501 }, (_, atMs) => {
    cut.readSnapshot();

    return cut.advance(atMs);
  }).flat();

  expect({
    steps: sliced,
    outcome: cut.readOutcome(),
    snapshot: cut.readSnapshot(),
  }).toStrictEqual({
    steps: [...steps],
    outcome: plain.readOutcome(),
    snapshot: plain.readSnapshot(),
  });
});

test.each([
  { groups: [] },
  { everyMs: 0 },
  { everyMs: 0.5 },
  { lastsMs: 0 },
  { lastsMs: 7_200_001 },
])('it refuses arrivals with %j', (change) => {
  const ctx = setupTest();

  expect(() => createStage([], ctx.buildInput(change))).toThrow();
});
