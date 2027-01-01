import { expect, test } from 'bun:test';
import { createAmbush } from '../test-utils/ambush/index';

function setupTest() {
  const ambush = createAmbush();

  const rollWolves = (policy: unknown) =>
    ambush.roll(ambush.buildPolicy().parse(policy), {
      rollRange: (least) => least,
      rollEnemies: (count) =>
        Array.from({ length: count }, () => ({
          kind: 'wolf',
          level: 1,
          xp: 1,
          lines: [],
          skills: [],
        })),
    });

  return { ambush, rollWolves };
}

test('it rolls a fight of a kind with its own saved field', () => {
  const ctx = setupTest();
  const definition = ctx.rollWolves({ kind: 'ambush', afterMs: 3000, size: 2 });
  const wolf = { kind: 'wolf', level: 1, xp: 1, lines: [], skills: [] };

  expect(definition).toStrictEqual({ kind: 'ambush', afterMs: 3000, groups: [[wolf, wolf]] });
});

test('it asks again at the time the kind names, before any enemy arrives', () => {
  const ctx = setupTest();
  const definition = ctx.rollWolves({ kind: 'ambush', afterMs: 3000, size: 2 });
  const encounter = ctx.ambush.open(definition, 60_000);
  const early = encounter.pickNext({ atUs: 0, enemiesLiving: 0 });

  expect([early.arrivals.length, early.askAgainAtUs, early.isOver]).toStrictEqual([
    0,
    3_000_000,
    false,
  ]);
});

test('it shows the progress of a fight whose enemies have not arrived', () => {
  const ctx = setupTest();
  const definition = ctx.rollWolves({ kind: 'ambush', afterMs: 3000, size: 2 });
  const encounter = ctx.ambush.open(definition, 60_000);

  encounter.pickNext({ atUs: 0, enemiesLiving: 0 }).applyState();

  expect(encounter.formatProgress({ atUs: 0, enemiesLiving: 0 })).toBe(
    'An ambush waits for 3000 ms',
  );
});

test('it keeps its state between arrivals, so every enemy arrives once the time comes', () => {
  const ctx = setupTest();
  const definition = ctx.rollWolves({ kind: 'ambush', afterMs: 3000, size: 2 });
  const encounter = ctx.ambush.open(definition, 60_000);

  encounter.pickNext({ atUs: 0, enemiesLiving: 0 }).applyState();

  const due = encounter.pickNext({ atUs: 3_000_000, enemiesLiving: 0 });

  expect([due.arrivals.length, due.askAgainAtUs, due.isOver]).toStrictEqual([2, null, false]);
});

test('it shows the progress of a fight whose enemies have arrived', () => {
  const ctx = setupTest();
  const definition = ctx.rollWolves({ kind: 'ambush', afterMs: 3000, size: 2 });
  const encounter = ctx.ambush.open(definition, 60_000);

  encounter.pickNext({ atUs: 0, enemiesLiving: 0 }).applyState();
  encounter.pickNext({ atUs: 3_000_000, enemiesLiving: 0 }).applyState();

  expect(encounter.formatProgress({ atUs: 3_000_000, enemiesLiving: 2 })).toBe('Ambushed');
});

test('it ends the fight once every enemy that arrived is dead', () => {
  const ctx = setupTest();
  const definition = ctx.rollWolves({ kind: 'ambush', afterMs: 3000, size: 2 });
  const encounter = ctx.ambush.open(definition, 60_000);

  encounter.pickNext({ atUs: 0, enemiesLiving: 0 }).applyState();
  encounter.pickNext({ atUs: 3_000_000, enemiesLiving: 0 }).applyState();

  const cleared = encounter.pickNext({ atUs: 4_000_000, enemiesLiving: 0 });

  expect([cleared.arrivals.length, cleared.askAgainAtUs, cleared.isOver]).toStrictEqual([
    0,
    null,
    true,
  ]);
});

test('it refuses a policy of another kind', () => {
  const ctx = setupTest();

  expect(() => ctx.ambush.measure({ kind: 'waves' })).toThrow();
});

test('it refuses a saved fight of another kind', () => {
  const ctx = setupTest();

  expect(() => ctx.ambush.open({ kind: 'waves' }, 60_000)).toThrow();
});
