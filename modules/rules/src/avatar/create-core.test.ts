import { expect, test } from 'bun:test';
import { createCore } from './index';

test('it starts with no XP, claimed time, open stage or break', () => {
  expect(createCore()).toStrictEqual({
    shape: 7,
    xp: 0,
    playedMs: 0,
    openStage: null,
    runBreak: null,
  });
});
