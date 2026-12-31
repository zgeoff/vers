import { expect, test } from 'bun:test';
import { APP_NUMBER, LOWEST_SENDING_APP } from '@vers/game-contract/constants';
import { pickAppRefusal } from './pick-app-refusal';

test.each([
  { name: 'no number', app: null },
  { name: 'an empty number', app: '' },
  { name: 'a number that no app has', app: '2.5' },
  { name: 'the number before a wipe', app: String(LOWEST_SENDING_APP - 1) },
])('it refuses an app with $name as outdated', (row) => {
  expect(pickAppRefusal(row.app)).toBe('APP_OUTDATED');
});

test('it asks an app that is newer than the server to try again', () => {
  expect(pickAppRefusal(String(APP_NUMBER + 1))).toBe('SERVICE_UNAVAILABLE');
});

test("it takes the server's own app and the oldest that may still send", () => {
  const refusals = [APP_NUMBER, LOWEST_SENDING_APP].map((number) => pickAppRefusal(String(number)));

  expect(refusals).toStrictEqual([null, null]);
});
