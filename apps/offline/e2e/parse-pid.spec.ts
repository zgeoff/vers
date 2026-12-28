import { expect, test } from '@playwright/test';
import { parsePID } from './parse-pid';

for (const text of [
  '',
  '\n',
  '0\n',
  '1\n',
  '-1\n',
  '12',
  '12a\n',
  '1.5\n',
  '12\n13\n',
  '9007199254740993\n',
]) {
  test(`it refuses ${JSON.stringify(text)} as a PID`, () => {
    expect(parsePID(text)).toBeNull();
  });
}

test('it reads the PID that a shell writes', () => {
  expect(parsePID('4321\n')).toBe(4321);
});
