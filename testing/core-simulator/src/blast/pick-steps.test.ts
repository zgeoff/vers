import { expect, test } from 'bun:test';
import { pickSteps, stepKinds } from './pick-steps';

function setupTest() {
  const swap = {
    kind: 'call',
    feature: 'stall',
    name: 'swap',
    sent: { itemID: 'drop-0' },
  } as const;

  return { drawn: { calls: [swap], slots: ['hand', 'charm'] } };
}

test('it gives a seed the same steps each time, and the next seed others', () => {
  const ctx = setupTest();
  const steps = pickSteps(9, ctx.drawn);

  expect(pickSteps(9, ctx.drawn)).toStrictEqual(steps);
  expect(pickSteps(10, ctx.drawn)).not.toStrictEqual(steps);
});

test('it opens a tab, plays 8 to 30 steps, and ends with a fight that waits for its pay', () => {
  const ctx = setupTest();
  const runs = Array.from({ length: 300 }, (_, seed) => pickSteps(seed, ctx.drawn));

  // one opening step before them, and the ten of the ending after
  const lengths = runs.map((steps) => steps.length - 11);

  expect(Math.min(...lengths)).toBe(8);
  expect(Math.max(...lengths)).toBe(30);
  expect(new Set(runs.map((steps) => steps[0]?.kind))).toStrictEqual(new Set(['open-tab']));
  expect(new Set(runs.map((steps) => steps.at(-1)?.kind))).toStrictEqual(new Set(['wait-for-pay']));
});

test('it draws every kind of step over many seeds', () => {
  const ctx = setupTest();

  const kinds = Array.from({ length: 300 }, (_, seed) => pickSteps(seed, ctx.drawn))
    .flat()
    .map((step): string => step.kind);

  expect(new Set(kinds)).toStrictEqual(new Set(stepKinds));
});

test("it makes a feature's call as its example has it, and with another ID", () => {
  const ctx = setupTest();

  const sent = Array.from({ length: 300 }, (_, seed) => pickSteps(seed, ctx.drawn))
    .flat()
    .flatMap((step) => (step.kind === 'call' ? [JSON.stringify(step.sent)] : []));

  expect(new Set(sent)).toStrictEqual(
    new Set(['{"itemID":"drop-0"}', '{"itemID":"drop-0-other"}']),
  );
});

test('it wears gear in each slot that the content names', () => {
  const ctx = setupTest();

  const slots = Array.from({ length: 300 }, (_, seed) => pickSteps(seed, ctx.drawn))
    .flat()
    .flatMap((step) => (step.kind === 'wear' ? [step.slot] : []));

  expect(new Set(slots)).toStrictEqual(new Set(['hand', 'charm']));
});

test('it draws no call when no feature has an example', () => {
  const ctx = setupTest();

  const kinds = Array.from({ length: 300 }, (_, seed) =>
    pickSteps(seed, { ...ctx.drawn, calls: [] }),
  )
    .flat()
    .map((step): string => step.kind);

  expect(kinds).not.toContain('call');
});
