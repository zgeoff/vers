import { expect, test } from 'bun:test';
import { formatCraft } from './format-craft';

test.each([
  {
    answer: { kind: 'done', moved: [] },
    hasAgreed: true,
    text: 'Sharpen changed Rare Sword, for 50 Gold.',
  },
  { answer: { kind: 'cancelled' }, hasAgreed: false, text: 'You left Rare Sword as it was.' },
  {
    answer: { kind: 'recipe-changed' },
    hasAgreed: false,
    text: 'The recipe has changed. You paid nothing, and Rare Sword is as it was. Look at it again.',
  },
  {
    answer: { kind: 'does-not-fit' },
    hasAgreed: true,
    text: "Sharpen can't add anything to Rare Sword. You paid nothing, and Rare Sword is as it was.",
  },
  {
    answer: { kind: 'in-use', untilMs: null },
    hasAgreed: true,
    text: "Rare Sword is still in use, by a fight that isn't paid yet or by another device. You paid nothing, and Rare Sword is as it was. Take it off there, or try again in a moment.",
  },
  {
    answer: { kind: 'unknown' },
    hasAgreed: false,
    text: 'The game could not be reached. You paid nothing, and Rare Sword is as it was. Try again.',
  },
  {
    answer: { kind: 'unknown' },
    hasAgreed: true,
    text: "The game hasn't answered yet, so Rare Sword may have changed. Check it to find out. You can't pay twice.",
  },
  {
    answer: { kind: 'refused', why: 'too-little' },
    hasAgreed: true,
    text: "You don't have 50 Gold. You paid nothing, and Rare Sword is as it was.",
  },
  {
    answer: { kind: 'refused', why: 'held' },
    hasAgreed: true,
    text: 'Rare Sword is held elsewhere, such as in a trade. Take it back before you change it.',
  },
  {
    answer: { kind: 'refused', why: 'not-yours' },
    hasAgreed: true,
    text: 'Rare Sword is no longer yours, so there is nothing to change.',
  },
  {
    answer: { kind: 'refused', why: 'terms-differ' },
    hasAgreed: true,
    text: 'The game refused (terms-differ). You paid nothing, and Rare Sword is as it was.',
  },
] as const)('it explains $answer with agreed $hasAgreed', (row) => {
  const message = formatCraft({
    answer: row.answer,
    recipe: 'Sharpen',
    name: 'Rare Sword',
    price: '50 Gold',
    hasAgreed: row.hasAgreed,
  });

  expect(message).toBe(row.text);
});
