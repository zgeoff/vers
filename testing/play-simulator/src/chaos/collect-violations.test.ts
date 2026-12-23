import { expect, test } from 'bun:test';
import { collectViolations } from './collect-violations';

test('it finds nothing wrong when the player has what was delivered', () => {
  const violations = collectViolations({
    device: {
      fightingAt: null,
      isOpen: true,
      isSignedIn: true,
      knownXP: 0,
      notices: [],
      undeliveredFights: 0,
    },
    play: {
      deliveredClears: ['0_0'],
      deliveredFights: 1,
      deliveredItems: 1,
      deliveredPlayMs: 60_000,
      deliveredWins: 1,
      deliveredXP: 90,
      keptPlayMs: 60_000,
      lostFights: 0,
      missingFights: [],
      unplayedSteps: 0,
    },
    player: {
      clearedPlaces: ['0_0'],
      heldFights: [],
      items: ['0_0/4/0'],
      level: 2,
      rejectedFights: [],
      xp: 90,
    },
  });

  expect(violations).toStrictEqual([]);
});

test('it names each rule that the player state breaks', () => {
  const violations = collectViolations({
    device: {
      fightingAt: '0_0',
      isOpen: true,
      isSignedIn: true,
      knownXP: 0,
      notices: ['play-refused'],
      undeliveredFights: 0,
    },
    play: {
      deliveredClears: ['0_0'],
      deliveredFights: 2,
      deliveredItems: 2,
      deliveredPlayMs: 60_000,
      deliveredWins: 1,
      deliveredXP: 90,
      keptPlayMs: 60_000,
      lostFights: 0,
      missingFights: ['fight-a'],
      unplayedSteps: 0,
    },
    player: {
      clearedPlaces: [],
      heldFights: ['fight-b'],
      items: [],
      level: 1,
      rejectedFights: ['fight-c'],
      xp: 40,
    },
  });

  expect(violations).toStrictEqual([
    'play was lost in fight-a',
    '90 XP was delivered and only 40 was paid',
    '2 items were delivered and 0 were paid',
    'the clears of 0_0 were not counted',
    'honest fights are held: fight-b',
    'honest fights were rejected: fight-c',
    'the device told the player their play was refused',
    'a stopped fight is running at 0_0',
  ]);
});
