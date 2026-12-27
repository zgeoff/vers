import { expect, test } from 'bun:test';
import { runInNewContext } from 'node:vm';
import { stringifyCanonical } from './index';

test('it orders plain objects from another realm', () => {
  const value: unknown = runInNewContext('({ b: 1, a: [2] })');

  expect(Reflect.apply(stringifyCanonical, undefined, [value])).toBe('{"a":[2],"b":1}');
});

test('it refuses inherited fields on a custom prototype rooted at null', () => {
  const prototype = { hidden: 'value' };

  Object.setPrototypeOf(prototype, null);

  const value: unknown = Object.create(prototype);

  expect(() => {
    Reflect.apply(stringifyCanonical, undefined, [value]);
  }).toThrow();
});

test('it orders every key by UTF-16 and preserves array order, escapes and Unicode', () => {
  expect(stringifyCanonical({ '\uE000': '\t', '😀': [true, null, -0, { 2: 'b', 10: 'a' }] })).toBe(
    '{"😀":[true,null,0,{"10":"a","2":"b"}],"\uE000":"\\t"}',
  );
});

test.each([NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, 0.1, '\uDC00', '\uD800'])(
  'it refuses a nested value outside the format (%p)',
  (value) => {
    expect(() => stringifyCanonical({ values: [value] })).toThrow();
  },
);

test('it refuses an unpaired surrogate in a key', () => {
  expect(() => stringifyCanonical({ '\uD800': true })).toThrow();
});

test('it refuses a missing array element', () => {
  const sparse: Array<number> = [];

  sparse.length = 1;

  expect(() => stringifyCanonical(sparse)).toThrow();
});

test('it refuses a cycle', () => {
  const array: Array<unknown> = [];

  array.push(array);

  expect(() => {
    Reflect.apply(stringifyCanonical, undefined, [array]);
  }).toThrow();
});

test.each([undefined, { missing: undefined }, 1n, new Map(), Symbol('value')])(
  'it refuses a non-JSON input (%p)',
  (value) => {
    expect(() => {
      Reflect.apply(stringifyCanonical, undefined, [value]);
    }).toThrow();
  },
);
