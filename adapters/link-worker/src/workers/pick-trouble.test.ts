import { expect, test } from 'bun:test';
import { pickTrouble } from './pick-trouble';

test.each([
  { kind: 'starting', why: null, trouble: null },
  { kind: 'ready', why: null, trouble: null },
  { kind: 'silent', why: null, trouble: 'silent' },
  { kind: 'failed', why: null, trouble: 'failed' },
  { kind: 'failed', why: 'Uncaught Error: disk failed', trouble: 'failed' },
  { kind: 'failed', why: 'Uncaught Error: newer', trouble: 'newer' },
  { kind: 'failed', why: "7 | throw Error('newer')\n\nerror: disk failed", trouble: 'failed' },
  { kind: 'failed', why: '7 | throw refusal\n\nerror: newer', trouble: 'newer' },
] as const)('it says $trouble for a game that is $kind because of $why', (row) => {
  expect(pickTrouble({ kind: row.kind, why: row.why })).toBe(row.trouble);
});
