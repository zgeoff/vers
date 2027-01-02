import { expect, test } from 'bun:test';
import { formatStuckItem } from './format-stuck-item';

test.each([
  {
    stuck: { kind: 'in-use' },
    text: "Rare Sword is still in use, by a fight that isn't paid yet or by another device. You still have it. Take it off there, or try again in a moment.",
  },
  {
    stuck: { kind: 'refused', why: 'held' },
    text: 'Rare Sword is held elsewhere. Take it back before you sell it.',
  },
  {
    stuck: { kind: 'refused', why: 'not-yours' },
    text: 'Rare Sword is no longer yours, so there is nothing to sell.',
  },
  {
    stuck: { kind: 'refused', why: 'no-such-thing' },
    text: 'Rare Sword is no longer yours, so there is nothing to sell.',
  },
] as const)('it explains $stuck', (row) => {
  const message = formatStuckItem(row.stuck, {
    name: 'Rare Sword',
    verb: 'sell',
    unchanged: 'You still have it.',
  });

  expect(message).toBe(row.text);
});
