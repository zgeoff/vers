import { expect, test } from 'bun:test';
import { buildMockFighter } from '../../test-utils/build-mock-fighter';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { updateSwings } from './update-swings';

test('it works out how long a swing lasts from how much of it is left', () => {
  const next = { skillID: 'weapon', progressPerMille: 200, readyAtMs: 2000 };

  const swings = updateSwings(
    new Map(),
    buildMockFrame({ frame: { atMs: 1000, fighters: [buildMockFighter({ next })] } }),
  );

  expect(swings).toStrictEqual(new Map([['avatar-0', { readyAtMs: 2000, intervalMs: 1250 }]]));
});

test('it keeps the length of a swing until the next one', () => {
  const next = { skillID: 'weapon', progressPerMille: 999, readyAtMs: 2000 };

  const swings = updateSwings(
    new Map([['avatar-0', { readyAtMs: 2000, intervalMs: 1250 }]]),
    buildMockFrame({ frame: { atMs: 1999, fighters: [buildMockFighter({ next })] } }),
  );

  expect(swings).toStrictEqual(new Map([['avatar-0', { readyAtMs: 2000, intervalMs: 1250 }]]));
});

test('it has no swing for a fighter that is held or down', () => {
  const next = { skillID: 'weapon', progressPerMille: 200, readyAtMs: null };

  const swings = updateSwings(
    new Map(),
    buildMockFrame({ frame: { fighters: [buildMockFighter({ next })] } }),
  );

  expect(swings).toStrictEqual(new Map());
});
