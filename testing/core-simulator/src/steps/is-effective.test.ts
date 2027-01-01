import { expect, test } from 'bun:test';
import { isEffective } from './is-effective';

test.each([
  ['open-tab', { isOpen: true }, null, true],
  ['open-tab', {}, null, false],
  ['close-tab', {}, null, false],
  ['set-connection', { isConnected: false }, null, true],
  ['set-connection', {}, null, false],
  ['settle', { settlements: 1 }, null, true],
  ['settle', {}, null, false],
  ['pass-time', {}, null, true],
  ['start-fight', {}, { kind: 'written' }, true],
  ['start-fight', {}, { kind: 'refused', reason: 'no-time-left' }, false],
  ['call', { batches: 1 }, { kind: 'answered', answer: { kind: 'sold' } }, true],
  ['call', {}, { kind: 'answered', answer: { kind: 'not-wanted' } }, false],
  ['call', {}, null, false],
  ['wait-for-pay', { settlements: 1 }, { kind: 'paid' }, true],
  ['wait-for-pay', {}, { kind: 'paid' }, false],
  ['earn-pay', {}, { kind: 'paid' }, true],
  ['earn-pay', {}, { kind: 'refused', reason: 'no-time-left' }, false],
  ['lose-reply', {}, null, false],
] as const)('it tells whether %s took effect, case %#', (kind, change, answer, took) => {
  const before = { isOpen: false, isConnected: true, settlements: 0, batches: 0 };

  expect(isEffective(kind, before, { ...before, ...change }, answer)).toBe(took);
});
