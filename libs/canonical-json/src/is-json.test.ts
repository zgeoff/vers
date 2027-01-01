import { expect, test } from 'bun:test';
import { isJson } from './index';

test('it accepts every kind of value that the format holds, at any depth', () => {
  expect(isJson([null, true, 'text', -3, { nested: [{}] }])).toBeTrue();
});

test.each([undefined, 0.5, Number.NaN, Number.MAX_SAFE_INTEGER + 1, 1n, () => null])(
  'it refuses a nested value that the format lacks (%p)',
  (value) => {
    expect(isJson({ list: [value] })).toBeFalse();
  },
);
