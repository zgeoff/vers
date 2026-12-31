import { expect, test } from 'bun:test';
import { pickFailedPlace } from './pick-failed-place';

test('it picks the first frame in the test file with its error, below a logged one and a helper', () => {
  const output = `error: Invalid stored step
      at settle (/copy/settle.ts:20:3)
error: condition timed out
      at until (/copy/with-device.ts:83:17)
      at async <anonymous> (/copy/situations/pay.test.ts:12:8)
      at async withDevice (/copy/with-device.ts:49:11)
      at async <anonymous> (/copy/situations/pay.test.ts:4:1)
`;

  expect(pickFailedPlace(output, 'situations/pay.test.ts')).toStrictEqual({
    path: '/copy/situations/pay.test.ts',
    line: 12,
    error: 'error: condition timed out',
  });
});

test('it picks nothing from a build that failed', () => {
  const output = "error: Cannot find module '@vers/play' from '/copy/situations/pay.test.ts'\n";

  expect(pickFailedPlace(output, 'situations/pay.test.ts')).toBeNull();
});
