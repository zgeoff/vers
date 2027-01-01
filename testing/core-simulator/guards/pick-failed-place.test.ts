import { expect, test } from 'bun:test';
import { pickFailedPlace } from './pick-failed-place';

test('it picks the error that the test file threw, after one that a service logged', () => {
  const output = `error: Invalid stored step
      at settle (/copy/settle.ts:20:3)
      at async <anonymous> (/copy/situations/pay.test.ts:9:8)
error: expect(received).toBe(expected)

Expected: 1
Received: 2

      at <anonymous> (/copy/situations/pay.test.ts:12:8)
      at async withDevice (/copy/with-device.ts:49:11)
      at async <anonymous> (/copy/situations/pay.test.ts:4:1)
`;

  expect(pickFailedPlace(output, 'situations/pay.test.ts')).toStrictEqual({
    path: '/copy/situations/pay.test.ts',
    line: 12,
    error: 'error: expect(received).toBe(expected)',
  });
});

test('it picks the line of a matcher that Bun lists above the test file with no path', () => {
  const output = `error: expect(received).toBeNull()

Received: "start"

      at toBeNull (unknown:1:1)
      at <anonymous> (/copy/situations/pay.test.ts:12:8)
      at async withDevice (/copy/with-device.ts:49:11)
`;

  expect(pickFailedPlace(output, 'situations/pay.test.ts')).toStrictEqual({
    path: '/copy/situations/pay.test.ts',
    line: 12,
    error: 'error: expect(received).toBeNull()',
  });
});

test('it picks nothing from a matcher with no path that failed in a helper', () => {
  const output = `error: expect(received).toBe(expected)
      at toBe (unknown:1:1)
      at fight (/copy/with-device.ts:57:33)
      at async <anonymous> (/copy/situations/pay.test.ts:12:8)
`;

  expect(pickFailedPlace(output, 'situations/pay.test.ts')).toBeNull();
});

test('it picks nothing from a helper that Bun lists with no path', () => {
  const output = `error: expect(received).toBe(expected)
      at toBe (unknown:1:1)
      at fight (unknown:4:7)
      at async <anonymous> (/copy/situations/pay.test.ts:12:8)
`;

  expect(pickFailedPlace(output, 'situations/pay.test.ts')).toBeNull();
});

test('it picks nothing from a matcher that failed in a helper', () => {
  const output = `error: expect(received).toBe(expected)
      at fight (/copy/with-device.ts:57:33)
      at async <anonymous> (/copy/situations/pay.test.ts:12:8)
`;

  expect(pickFailedPlace(output, 'situations/pay.test.ts')).toBeNull();
});

test('it picks nothing from a build that failed', () => {
  const output = "error: Cannot find module '@vers/play' from '/copy/situations/pay.test.ts'\n";

  expect(pickFailedPlace(output, 'situations/pay.test.ts')).toBeNull();
});
