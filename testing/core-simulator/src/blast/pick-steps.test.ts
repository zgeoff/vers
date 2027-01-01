import { expect, test } from 'bun:test';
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

  // one opening step before them, and the ending after
  const lengths = runs.map((steps) => steps.length - 2);

  expect(Math.min(...lengths)).toBe(8);
  expect(Math.max(...lengths)).toBe(30);
  expect(new Set(runs.map((steps) => steps[0]?.kind))).toStrictEqual(new Set(['open-tab']));
  expect(new Set(runs.map((steps) => steps.at(-1)?.kind))).toStrictEqual(new Set(['earn-pay']));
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

test('it ends on the device that the player signed in to last with a connection', () => {
  const ctx = setupTest();

  const ends = Array.from({ length: 300 }, (_, seed) => {
    const steps = pickSteps(seed, ctx.drawn);

    const signIns = steps.flatMap((step, index) => {
      const isOnline =
        step.kind === 'sign-in' &&
        steps
          .slice(0, index)
          .flatMap((earlier) =>
            earlier.kind === 'set-connection' && earlier.device === step.device ? [earlier.to] : [],
          )
          .at(-1) !== 'off';

      return isOnline ? [step.device] : [];
    });

    const last = steps.flatMap((step) => (step.kind === 'earn-pay' ? [step.device] : []));

    return [signIns.at(-1) ?? 'laptop', ...last].join(' then ');
  });

  expect(new Set(ends)).toStrictEqual(new Set(['laptop then laptop', 'phone then phone']));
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
