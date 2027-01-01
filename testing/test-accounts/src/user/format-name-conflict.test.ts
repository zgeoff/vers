import { expect, test } from 'bun:test';
import { formatNameConflict } from './format-name-conflict';

test('it asks for another account name when another account holds the avatar name', () => {
  expect(formatNameConflict('avatar name', 'qaaah')).toBe(
    'another account holds the avatar name qaaah; pick another --user',
  );
});
