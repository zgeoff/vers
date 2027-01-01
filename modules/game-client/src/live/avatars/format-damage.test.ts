import { expect, test } from 'bun:test';
import { formatDamage } from './format-damage';

test.each([
  { title: 'both ends of a range', least: 10_000, most: 20_000, added: 8000, text: '18 to 28' },
  { title: 'one number for a fixed hit', least: 14_000, most: 14_000, added: 0, text: '14' },
  {
    title: 'one number for ends that round alike',
    least: 1600,
    most: 2400,
    added: 0,
    text: '2',
  },
  {
    title: 'nothing in place of a loss',
    least: 1000,
    most: 5000,
    added: -3000,
    text: '0 to 2',
  },
])('it gives $title', (row) => {
  expect(formatDamage({ leastMilli: row.least, mostMilli: row.most }, row.added)).toBe(row.text);
});
