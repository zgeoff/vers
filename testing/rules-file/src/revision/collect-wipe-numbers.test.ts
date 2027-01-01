import { expect, test } from 'bun:test';
import { collectWipeNumbers } from './collect-wipe-numbers';

// when only the play format goes up, this fails until the change also wipes both databases and
// refuses the apps from before it
test('it wipes both databases and refuses older apps with each new play format', () => {
  const numbers = collectWipeNumbers();

  expect(numbers).toStrictEqual({
    playFormat: 11,
    appNumber: 10,
    lowestSendingApp: 10,
    game: `wipe-${numbers.playFormat}`,
    features: `wipe-${numbers.playFormat}`,
  });
});
