import { expect, test } from 'bun:test';
import type { LedgerAnswer } from '@vers/ledger-contract';
import { formatSale } from './format-sale';

test('it says what the shop paid', () => {
  const answer: LedgerAnswer = {
    kind: 'done',
    moved: [
      {
        kind: 'item',
        itemID: 'sword',
        from: { kind: 'avatar', avatarID: 'sage' },
        to: null,
      },
      {
        kind: 'count',
        count: { name: 'gold', amount: 20 },
        from: null,
        to: { kind: 'avatar', avatarID: 'sage' },
      },
    ],
  };

  expect(formatSale({ answer, name: 'Rare Sword', hasAgreed: true })).toBe(
    'Sold Rare Sword for 20 gold.',
  );
});

test.each([
  { answer: { kind: 'cancelled' }, hasAgreed: false, text: /^You kept Rare Sword/u },
  { answer: { kind: 'not-wanted' }, hasAgreed: false, text: /doesn't buy Rare Sword/u },
  { answer: { kind: 'in-use', untilMs: null }, hasAgreed: true, text: /still in use/u },
  { answer: { kind: 'unknown' }, hasAgreed: false, text: /could not be reached.*still have/u },
  { answer: { kind: 'unknown' }, hasAgreed: true, text: /may be sold.*Check the sale/u },
  {
    answer: { kind: 'refused', why: 'over-daily-limit' },
    hasAgreed: true,
    text: /after midnight UTC/u,
  },
  { answer: { kind: 'refused', why: 'held' }, hasAgreed: true, text: /held elsewhere/u },
  { answer: { kind: 'refused', why: 'not-yours' }, hasAgreed: true, text: /no longer yours/u },
  { answer: { kind: 'refused', why: 'no-such-thing' }, hasAgreed: true, text: /no longer yours/u },
  { answer: { kind: 'refused', why: 'too-much' }, hasAgreed: true, text: /hold that much gold/u },
  {
    answer: { kind: 'refused', why: 'terms-differ' },
    hasAgreed: true,
    text: /refused the sale \(terms-differ\).*still have/u,
  },
] as const)('it explains $answer with agreed $hasAgreed', (row) => {
  expect(formatSale({ answer: row.answer, name: 'Rare Sword', hasAgreed: row.hasAgreed })).toMatch(
    row.text,
  );
});
