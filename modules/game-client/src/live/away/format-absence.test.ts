import { expect, test } from 'bun:test';
import { buildMockClose } from '../../test-utils/build-mock-close';
import { formatAbsence } from './format-absence';

test('it adds up what the game has paid', () => {
  const lines = formatAbsence({
    absenceID: 'away',
    closes: [buildMockClose({ xp: 5, kills: 2 }), buildMockClose({ xp: 7, kills: 1 })],
    skippedMs: 0,
    levels: 1,
  });

  expect(lines).toStrictEqual(['While you were away: 2 fights, 3 kills, +12 XP, 1 level gained.']);
});

test('it counts the XP of fights that still wait, and says what waits, what was lost and how long nothing played', () => {
  const lines = formatAbsence({
    absenceID: 'away',
    closes: [
      buildMockClose({ state: 'paid', xp: 1 }),
      buildMockClose({ state: 'unsent' }),
      buildMockClose({ state: 'stored' }),
      buildMockClose({ state: 'stored' }),
      buildMockClose({ state: 'lost', xp: 100 }),
    ],
    skippedMs: 3_600_000,
    levels: 0,
  });

  expect(lines).toStrictEqual([
    'While you were away: 4 fights, 4 kills, +16 XP.',
    '1 fight waits to be sent. +5 XP of that and the rewards come later.',
    '2 fights wait to be checked. +10 XP of that and the rewards come later.',
    '1 fight was lost, with no pay.',
    'Nothing was played for 1 h of it, because this device can play only so long with no connection.',
  ]);
});
