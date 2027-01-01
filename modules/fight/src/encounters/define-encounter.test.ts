import { expect, test } from 'bun:test';
import { createAmbush } from '../test-utils/ambush/index';

test('it opens a fight of a kind with its own saved field, and keeps its state between arrivals', () => {
  const ambush = createAmbush();
  const wolf = { kind: 'wolf', level: 1, xp: 1, lines: [], skills: [] };
  const policy = ambush.buildPolicySchema().parse({ kind: 'ambush', afterMs: 3000, size: 2 });

  const definition = ambush.roll(policy, {
    rollRange: (least) => least,
    rollEnemies: (count) => Array.from({ length: count }, () => wolf),
  });

  const encounter = ambush.open(definition, 60_000);
  const early = encounter.pickNext({ atUs: 0, enemiesLiving: 0 });

  early.applyState();

  const waiting = encounter.formatProgress({ atUs: 0, enemiesLiving: 0 });
  const due = encounter.pickNext({ atUs: 3_000_000, enemiesLiving: 0 });

  due.applyState();

  const cleared = encounter.pickNext({ atUs: 4_000_000, enemiesLiving: 0 });

  expect({
    definition,
    early: [early.arrivals.length, early.askAgainAtUs, early.isOver],
    waiting,
    due: [due.arrivals.length, due.askAgainAtUs, due.isOver],
    fighting: encounter.formatProgress({ atUs: 3_000_000, enemiesLiving: 2 }),
    cleared: [cleared.arrivals.length, cleared.askAgainAtUs, cleared.isOver],
  }).toStrictEqual({
    definition: { kind: 'ambush', afterMs: 3000, groups: [[wolf, wolf]] },
    early: [0, 3_000_000, false],
    waiting: 'An ambush waits for 3000 ms',
    due: [2, null, false],
    fighting: 'Ambushed',
    cleared: [0, null, true],
  });
});

test('it refuses a policy and a saved fight of another kind', () => {
  const ambush = createAmbush();

  expect(() => ambush.measure({ kind: 'waves' })).toThrow();
  expect(() => ambush.open({ kind: 'waves' }, 60_000)).toThrow();
});
