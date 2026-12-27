import { expect, test } from 'bun:test';
import { createRNG } from './index';

test('it gives the recorded draws and the current state for the step hash', () => {
  const rng = createRNG('b3a22c56a17a3fbf624300da12d996d4');
  const rolls = Array.from({ length: 3 }, () => rng.getInt(0, 999_999));

  expect({ rolls, state: rng.getState() }).toStrictEqual({
    rolls: [909_651, 915_869, 459_719],
    state: '63e5e74fdc7d2d4d63ab6ce594ae0096',
  });
});

test.each([
  [0, 2 ** 32, 3_289_816_975, 'f8d68d1e3230a170628bedef01c66fa7'],
  [
    -Number.MAX_SAFE_INTEGER,
    Number.MAX_SAFE_INTEGER,
    -3_423_246_210_786_082,
    '07762a3f442456342bd35a3bf7390d53',
  ],
  [0, 2 ** 33 - 1, 5_932_883_165, '07762a3f442456342bd35a3bf7390d53'],
  [-5_000_000_000_000, 5_000_000_000_000, -4_620_404_962_083, '07762a3f442456342bd35a3bf7390d53'],
] as const)('it reproduces a wide legacy draw from %p to %p', (min, max, draw, state) => {
  const rng = createRNG('b3a22c56a17a3fbf624300da12d996d4');

  expect({ draw: rng.getInt(min, max), state: rng.getState() }).toStrictEqual({ draw, state });
});

test('it advances past rejected words before returning a draw', () => {
  const rng = createRNG('00000000000000010000000000000001');

  expect({ roll: rng.getInt(0, 2_147_483_648), state: rng.getState() }).toStrictEqual({
    roll: 1_101_284_640,
    state: '3500118005a521003480840024220010',
  });
});

test('it advances the fight sequence for equal ends', () => {
  const rng = createRNG('b3a22c56a17a3fbf624300da12d996d4');

  expect({ roll: rng.getInt(1, 1), state: rng.getState() }).toStrictEqual({
    roll: 1,
    state: 'abcce510a57b0b4774752d7a3c259196',
  });
});

test.each(['0'.repeat(32), 'abc', 'A'.repeat(32), 'g'.repeat(32)])(
  'it rejects an invalid starting state (%s)',
  (state) => {
    expect(() => createRNG(state)).toThrow();
  },
);
