import { expect, test } from 'bun:test';
import { isPlayable } from '../steps/is-playable';
import type { Step } from '../steps/step-schema';
import { STEP_WEIGHTS } from './constants';
import { pickSteps } from './pick-steps';

function setupTest() {
  const swap = {
    kind: 'call',
    feature: 'stall',
    name: 'swap',
    sent: { itemID: 'drop-0' },
  } as const;

  return { drawn: { calls: [swap], slots: ['hand', 'charm'] } };
}

test('it gives a seed the same steps each time', () => {
  const ctx = setupTest();
  const steps = pickSteps(9, ctx.drawn);

  expect(pickSteps(9, ctx.drawn)).toStrictEqual(steps);
});

test('it gives each seed steps of its own, past 32 bits too', () => {
  const ctx = setupTest();

  const runs = [9, 10, 9 + 2 ** 32, 9 + 2 ** 33].map((seed) =>
    JSON.stringify(pickSteps(seed, ctx.drawn)),
  );

  expect(new Set(runs).size).toBe(4);
});

test('it opens a tab, plays 8 to 30 steps, and ends with a fight that waits for its pay', () => {
  const ctx = setupTest();
  const runs = Array.from({ length: 300 }, (_, seed) => pickSteps(seed, ctx.drawn));

  // The opening step and each fight that waits for its pay are no random steps. Nor is the content
  // that half the runs start with.
  const lengths = runs.map((steps) => steps.filter((step) => step.kind !== 'earn-pay').length - 1);

  expect(Math.min(...lengths)).toBe(8);
  expect(Math.max(...lengths)).toBe(31);
  expect(new Set(runs.map((steps) => steps[0]?.kind))).toStrictEqual(new Set(['open-tab']));
  expect(new Set(runs.map((steps) => steps.at(-1)?.kind))).toStrictEqual(new Set(['earn-pay']));
});

test('it starts half the runs with a paid fight, which leaves an item to wear and to sell', () => {
  const ctx = setupTest();
  const starts = Array.from({ length: 300 }, (_, seed) => pickSteps(seed, ctx.drawn)[1]?.kind);

  expect(starts.filter((kind) => kind === 'earn-pay').length).toBeWithin(120, 181);
});

test('it draws every kind of step over many seeds', () => {
  const ctx = setupTest();

  const kinds = Array.from({ length: 300 }, (_, seed) => pickSteps(seed, ctx.drawn))
    .flat()
    .map((step): string => step.kind);

  expect(new Set(kinds)).toStrictEqual(new Set(Object.keys(STEP_WEIGHTS)));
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

test('it leaves the last fight to the device that the player signed in on last', () => {
  const ctx = setupTest();
  const ends = Array.from({ length: 300 }, (_, seed) => pickSteps(seed, ctx.drawn).at(-1));

  expect(ends).toSatisfyAll((step) => Bun.deepEquals(step, { kind: 'earn-pay' }));
});

test('it draws for an offline world only the steps that one can play, and each of those', () => {
  const ctx = setupTest();

  const steps = Array.from({ length: 300 }, (_, seed) =>
    pickSteps(seed, ctx.drawn, 'offline'),
  ).flat();

  expect(steps).toSatisfyAll((step: Step) => isPlayable('offline', step));

  expect(new Set(steps.map((step) => step.kind))).toStrictEqual(
    new Set([
      'open-tab',
      'close-tab',
      'start-fight',
      'leave-fight',
      'go-on',
      'end-run',
      'set-at-break',
      'wear',
      'call',
      'pass-time',
      'ship-update',
      'kill-tab',
      'kill-service',
      'wait-for-pay',
      'earn-pay',
    ]),
  );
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
