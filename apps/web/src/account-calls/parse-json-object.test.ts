import { expect, test } from 'bun:test';
import { parseJSONObject } from './parse-json-object';

test('it reads an object', () => {
  expect(parseJSONObject('{"one":1}')).toStrictEqual({ one: 1 });
});

test.each(['', '{', '[]', '"text"', 'null'])('it gives null for %j', (text) => {
  expect(parseJSONObject(text)).toBeNull();
});
