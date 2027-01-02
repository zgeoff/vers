import { expect, test } from 'bun:test';
import { findEnvGaps } from './find-env-gaps';

test('it reports each source missing a required key', () => {
  const gaps = findEnvGaps(
    ['SESSION_SECRET', 'GAME_URL'],
    [
      { available: new Set(['SESSION_SECRET']), label: 'fly.toml' },
      { available: new Set(['SESSION_SECRET', 'GAME_URL']), label: 'stack.env' },
      { available: new Set(), label: '.env.development' },
    ],
  );

  expect(gaps).toStrictEqual([
    { label: 'fly.toml', missing: ['GAME_URL'] },
    { label: '.env.development', missing: ['SESSION_SECRET', 'GAME_URL'] },
  ]);
});

test('it reports nothing when every source covers the requirement', () => {
  const gaps = findEnvGaps(
    ['SESSION_SECRET'],
    [{ available: new Set(['SESSION_SECRET', 'EXTRA']), label: 'fly.toml' }],
  );

  expect(gaps).toBeEmpty();
});
