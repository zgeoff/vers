import { expect, test } from 'bun:test';
import { formatName } from './format-name';

test.each([
  ['baseLife', 'Base life'],
  ['damageMilli', 'Damage (thousandths)'],
  ['attackTimeMs', 'Attack time (ms)'],
  ['brawler-den', 'Brawler den'],
  ['XP', 'XP'],
])('it writes %p as %p', (name, words) => {
  expect(formatName(name)).toBe(words);
});
