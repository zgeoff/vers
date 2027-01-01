import { expect, test } from 'bun:test';
import { formatRunOutput } from './format-run-output';

test('it leaves out the browser calls of a test that passed', () => {
  const output = [
    '2026-01-01T00:00:00.000Z pw:api => evaluate started',
    '(pass) it plays [5.00ms]',
  ].join('\n');

  expect(formatRunOutput(output)).toBe('(pass) it plays [5.00ms]');
});

test('it shows the last browser calls of a test that failed, and none of the test before it', () => {
  const early = '2026-01-01T00:00:00.000Z pw:api => close started';
  const last = '2026-01-01T00:00:01.000Z pw:api => evaluate started';

  const output = [
    early,
    '(pass) it plays [5.00ms]',
    last,
    'error: it hung',
    '(fail) it stops [30000.00ms]',
  ].join('\n');

  expect(formatRunOutput(output)).toBe(
    ['(pass) it plays [5.00ms]', 'error: it hung', last, '(fail) it stops [30000.00ms]'].join('\n'),
  );
});
