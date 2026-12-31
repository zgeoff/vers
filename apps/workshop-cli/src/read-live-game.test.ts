import { expect, test } from 'bun:test';
import { readLiveGame } from './read-live-game';

test('it picks the local game when neither setting is there', () => {
  expect(readLiveGame({ WORKSHOP_GAME_URL: '' })).toBeUndefined();
});

test('it reads the address and the key of the live game', () => {
  const env = { WORKSHOP_GAME_URL: 'http://localhost:7000', WORKSHOP_OPERATOR_KEY: 'pem' };

  expect(readLiveGame(env)).toStrictEqual({ url: 'http://localhost:7000', operatorKey: 'pem' });
});

test('it never prints a key that is in the place of the address', () => {
  const env = { WORKSHOP_GAME_URL: 'secret pem', WORKSHOP_OPERATOR_KEY: 'http://localhost:7000' };

  expect(() => readLiveGame(env)).toThrowWithMessage(Error, 'WORKSHOP_GAME_URL is not a URL');
});

test.each([
  { env: { WORKSHOP_GAME_URL: 'http://localhost:7000' } },
  { env: { WORKSHOP_OPERATOR_KEY: 'pem' } },
])('it refuses one setting without the other: $env', (row) => {
  expect(() => readLiveGame(row.env)).toThrowWithMessage(Error, /Set both/u);
});
