import { expect, test } from 'bun:test';
import { toDraftName } from './to-draft-name';

test.each([
  ['Harder wolves!', 'harder-wolves'],
  ['  harder--wolves  ', 'harder-wolves'],
  ['wolf 2', 'wolf-2'],
  ['!!', ''],
  [`${'a'.repeat(63)} b`, 'a'.repeat(63)],
])('it saves %p as %p', (text, name) => {
  expect(toDraftName(text)).toBe(name);
});
