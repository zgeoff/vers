import { expect, test } from 'bun:test';
import { createCore } from './index';

test('it starts with no XP, claimed time or open stage', () => {
  expect(createCore()).toStrictEqual({ shape: 5, xp: 0, playedMs: 0, openStage: null });
});
