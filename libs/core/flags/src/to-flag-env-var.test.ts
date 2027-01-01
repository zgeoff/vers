import { expect, test } from 'bun:test';
import { toFlagEnvVar } from './to-flag-env-var';

test('it prefixes and screaming-snakes a flag key into its env var name', () => {
  expect(toFlagEnvVar('game-renderer')).toBe('FEATURE_GAME_RENDERER');
});
