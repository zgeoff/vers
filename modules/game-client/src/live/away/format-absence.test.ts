import { expect, test } from 'bun:test';
import { buildMockClose } from '../../test-utils/build-mock-close';
import { formatAbsence } from './format-absence';

test('it adds up what the game has paid', () => {
  const lines = formatAbsence({
    closes: [buildMockClose({ xp: 5, kills: 2 }), buildMockClose({ xp: 7, kills: 1 })],
    skippedMs: 0,
  });

  expect(lines).toStrictEqual(['While you were away: 2 fights, 3 kills, +12 XP.']);
});

test('it says what still waits, what was lost and how long nothing played', () => {
  const lines = formatAbsence({
    closes: [
      buildMockClose({ state: 'unsent' }),
      buildMockClose({ state: 'stored' }),
      buildMockClose({ state: 'stored' }),
      buildMockClose({ state: 'lost', xp: 100 }),
    ],
    skippedMs: 3_600_000,
  });

  expect(lines).toStrictEqual([
    'While you were away: 4 fights, 4 kills, +15 XP.',
    '1 fight waits to be sent. The XP and rewards come after that.',
    '2 fights wait to be checked. The XP and rewards come after that.',
    '1 fight was lost, with no pay.',
    'Nothing was played for 1 h of it, because this device can play only so long with no connection.',
  ]);
});
