import { expect, test } from 'bun:test';
import fc from 'fast-check';
import { createFight } from './create-fight';
import { buildExampleFight, createStage, defineEffect } from './index';
import type { FightEvent, FightMoment } from './types';

function setupTest() {
  const input = buildExampleFight({
    name: 'test',
    avatar: [{ stat: 'fight/damage', amount: 0 }],
    encounter: { kind: 'waves', groups: [[{ kind: 'wolf', lines: [] }]] },
  }).input;

  const moments: Array<FightMoment> = [];

  const options = {
    onMoment: (moment: FightMoment) => {
      moments.push(moment);
    },
  };

  return { input, moments, options };
}

test('it reflects hits exactly once even when both sides reflect', () => {
  const ctx = setupTest();

  const reflect = defineEffect<'fight', number>({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) =>
      event.kind === 'hit-finished' && view.self === event.hit.to
        ? {
            state,
            moves: [
              { kind: 'hurt', by: view.self, to: event.hit.by, amountMilli: event.lostMilli },
            ],
          }
        : null,
  });

  const stage = createStage([reflect], ctx.input, ctx.options);

  stage.advance(1001);

  expect({
    life: stage.readSnapshot().fighters.map((fighter) => fighter.lifeMilli),
    hurts: ctx.moments.filter((moment) => moment.kind === 'hurt'),
  }).toStrictEqual({
    life: [80_000, 80_000],
    hurts: [
      {
        kind: 'hurt',
        atUs: 1_000_001,
        by: 'group-0-enemy-0',
        to: 'avatar-0',
        effect: 'fight',
        lost: { leftMilli: 80_000, lostMilli: 10_000 },
      },
      {
        kind: 'hurt',
        atUs: 1_000_001,
        by: 'avatar-0',
        to: 'group-0-enemy-0',
        effect: 'fight',
        lost: { leftMilli: 80_000, lostMilli: 10_000 },
      },
    ],
  });
});

test('it wakes the avatar first, cancels the dead wolf and delivers its death last', () => {
  const ctx = setupTest();
  const heard: Array<string> = [];

  const timer = defineEffect<'fight', number>({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) => {
      heard.push(`${view.self} ${event.kind}`);

      if (event.kind === 'enemies-arrived') {
        return { state: 1, wakeAfterUs: 999_999 };
      }

      if (event.kind !== 'woke') {
        return null;
      }

      return {
        state,
        moves: [{ kind: 'hurt', by: view.self, to: 'group-0-enemy-0', amountMilli: 100_000 }],
      };
    },
  });

  const stage = createStage([timer], ctx.input, ctx.options);

  stage.advance(2000);

  expect({ heard, kinds: ctx.moments.map((moment) => moment.kind) }).toStrictEqual({
    heard: [
      'avatar-0 enemies-arrived',
      'group-0-enemy-0 enemies-arrived',
      'avatar-0 woke',
      'avatar-0 died',
      'group-0-enemy-0 died',
    ],
    kinds: ['enemies-arrived', 'hurt', 'died'],
  });
});

test('it counts a replaced timer but wakes only its replacement before event delivery', () => {
  const ctx = setupTest();
  const seen: Array<FightEvent['kind']> = [];

  const timer = defineEffect<'fight', number>({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) => {
      if (view.self !== 'avatar-0') {
        return null;
      }

      seen.push(event.kind);

      if (event.kind === 'enemies-arrived') {
        return { state, wakeAfterUs: 1_000_000 };
      }

      if (event.kind === 'skill-used') {
        return { state, wakeAfterUs: 100 };
      }

      return null;
    },
  });

  const run = createFight([timer], ctx.input);
  const stage = run.stage;
  const work = run.work;

  stage.advance(1001);

  expect({ seen, work }).toStrictEqual({
    seen: [
      'enemies-arrived',
      'woke',
      'skill-used',
      'hit-finished',
      'skill-used',
      'hit-finished',
      'woke',
    ],
    work: { entries: 10, calls: 12, sequences: 2 },
  });
});

test('it gives every cut, snapshot and listener the same steps, work and outcome', () => {
  const ctx = setupTest();

  const effect = defineEffect<'fight', number>({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) => {
      if (event.kind === 'woke') {
        return {
          state: 0,
          moves: [{ kind: 'hurt', by: view.self, to: view.self, amountMilli: state }],
        };
      }

      if (event.kind !== 'skill-used') {
        return null;
      }

      return { state: view.roll('test'), wakeAfterUs: 300_000 };
    },
  });

  const plain = createFight([effect], ctx.input);
  const steps = plain.stage.advance(30_000);

  const expected = {
    steps: [...steps],
    work: plain.work,
    outcome: plain.stage.readOutcome(),
    snapshot: plain.stage.readSnapshot(),
  };

  const times = fc.array(fc.integer({ min: 0, max: 30_000 }));

  fc.assert(
    fc.property(times, (cuts) => {
      const run = createFight([effect], ctx.input, ctx.options);

      const sliced = [...cuts, 30_000]
        .toSorted((left, right) => left - right)
        .flatMap((atMs) => {
          run.stage.readSnapshot();

          return run.stage.advance(atMs);
        });

      expect({
        steps: sliced,
        work: run.work,
        outcome: run.stage.readOutcome(),
        snapshot: run.stage.readSnapshot(),
      }).toStrictEqual(expected);
    }),
  );
});

test.each([{ wakeAfterUs: 0 }, { wakeAfterUs: 0.1 }, { wakeAfterUs: -1 }])(
  'it refuses timer %j',
  (timer) => {
    const ctx = setupTest();

    const effect = defineEffect({
      id: 'fight',
      stats: ['fight/life'],
      start: 0,
      react: (state) => ({ state, ...timer }),
    });

    expect(() => createStage([effect], ctx.input).advance(1)).toThrow();
  },
);

test.each([{ amountMilli: -1 }, { amountMilli: 0.5 }, { by: 'unknown' }, { to: 'unknown' }])(
  'it refuses hurt %j',
  (override) => {
    const ctx = setupTest();

    const effect = defineEffect({
      id: 'fight',
      stats: ['fight/life'],
      start: 0,
      react: (state) => ({
        state,
        moves: [{ kind: 'hurt', by: 'avatar-0', to: 'avatar-0', amountMilli: 5, ...override }],
      }),
    });

    expect(() => createStage([effect], ctx.input).advance(1)).toThrow();
  },
);

test('it leaves steps and work alone when no line activates an effect', () => {
  const ctx = setupTest();

  const absent = defineEffect({
    id: 'unused',
    stats: ['unused/stat'],
    start: 0,
    react: () => {
      throw new Error('inactive');
    },
  });

  const plain = createFight([], ctx.input);
  const run = createFight([absent], ctx.input);

  expect({
    steps: run.stage.advance(11_000),
    work: run.work,
    outcome: run.stage.readOutcome(),
  }).toStrictEqual({
    steps: plain.stage.advance(11_000),
    work: plain.work,
    outcome: plain.stage.readOutcome(),
  });
});

test('it lets the last death trigger a second death one microsecond later', () => {
  const ctx = setupTest();

  const effect = defineEffect({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state, event, view) => {
      if (event.kind !== 'died' || event.who !== view.self || event.by !== 'avatar-0') {
        return null;
      }

      return {
        state,
        moves: [{ kind: 'hurt', by: view.self, to: event.by, amountMilli: 100_000 }],
      };
    },
  });

  const stage = createStage([effect], ctx.input, ctx.options);

  stage.advance(11_000);

  expect({
    deaths: ctx.moments.filter((moment) => moment.kind === 'died'),
    outcome: stage.readOutcome(),
  }).toStrictEqual({
    deaths: [
      { kind: 'died', who: 'group-0-enemy-0', by: 'avatar-0', atUs: 10_000_000 },
      { kind: 'died', who: 'avatar-0', by: 'group-0-enemy-0', atUs: 10_000_001 },
    ],
    outcome: {
      end: 'defeated',
      cause: 'death',
      atMs: 10_001,
      total: {
        xp: 1,
        drops: [{ enemy: 'wolf', count: 1 }],
        figures: [{ name: 'fight/kills', subject: 'wolf', amount: 1 }],
      },
    },
  });
});

test('it stops a timer from running past the deadline', () => {
  const ctx = setupTest();

  const effect = defineEffect({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (state) => ({ state, wakeAfterUs: 1000 }),
  });

  const run = createFight([effect], { ...ctx.input, maximumMs: 1 });

  run.stage.advance(2);

  expect(run.work).toStrictEqual({ entries: 2, calls: 2, sequences: 0 });
});

test('it collects all answers before publishing state, figures and timers, then plays moves', () => {
  const ctx = setupTest();
  const seen: Array<unknown> = [];

  const observe = () => {
    const snapshot = stage.readSnapshot();
    const [avatar] = snapshot.fighters;

    seen.push([avatar?.lifeMilli, avatar?.effects, snapshot.total.figures]);
  };

  const effect = defineEffect<'fight', number>({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (_state, event, view) => {
      if (event.kind !== 'enemies-arrived') {
        return null;
      }

      observe();

      return {
        state: 1,
        wakeAfterUs: 2000,
        figures: [{ name: 'fight/kills', subject: '', amount: 1 }],
        moves: [{ kind: 'hurt', by: view.self, to: 'avatar-0', amountMilli: 1 }],
      };
    },
  });

  const stage = createStage([effect], ctx.input, {
    onMoment: (moment) => {
      if (moment.kind === 'hurt') {
        observe();
      }
    },
  });

  stage.advance(1);

  const active = [{ id: 'fight', wakesAtMs: 3 }];
  const figures = [{ name: 'fight/kills', subject: '', amount: 2 }];

  expect(seen).toStrictEqual([
    [100_000, [], []],
    [100_000, [], []],
    [99_999, active, figures],
    [99_998, active, figures],
  ]);
});

test('it keeps fight events immutable across copies', () => {
  const ctx = setupTest();
  const skills: Array<string> = [];

  const effect = defineEffect({
    id: 'fight',
    stats: ['fight/life'],
    start: 0,
    react: (_, event, view) => {
      if (event.kind === 'hit-finished') {
        if (view.self === 'avatar-0') {
          Reflect.set(event.hit, 'skill', 'changed');
        }

        skills.push(event.hit.skill);
      }

      return null;
    },
  });

  const stage = createStage([effect], ctx.input);

  stage.advance(1001);

  expect(skills).toStrictEqual(['weapon', 'weapon', 'weapon', 'weapon']);
});
