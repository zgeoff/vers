import { expect, test } from 'bun:test';
import { readSettings } from './read-settings';

test('it names the first invalid field before opening a file or binding a port', () => {
  expect(readSettings('game', { REPLAY_URL: 'wrong' })).toStrictEqual({
    kind: 'refused',
    field: 'REPLAY_URL',
    message: 'is not a URL',
  });
});

test('it accepts positive concurrency and refuses zero', () => {
  const settings = readSettings('game', {
    REPLAY_URL: 'http://localhost',
    ACCOUNTS_URL: 'http://localhost',
    KEYS_URL: 'http://localhost',
    PORT: '8888',
    FIGHTS_AT_ONCE: '0',
    PUBLIC_KEYS: JSON.stringify({
      players: [],
      yeses: [],
      services: { accounts: [], game: [], features: [], publisher: [], release: [], operator: [] },
    }),
  });

  expect(settings).toMatchObject({ kind: 'refused', field: 'FIGHTS_AT_ONCE' });
});

test('it starts game without an accounts address until player sessions are built', () => {
  const settings = readSettings('game', {
    REPLAY_URL: 'http://localhost',
    KEYS_URL: 'http://localhost',
    SIGNING_KEY: 'test',
    PORT: '3000',
    PUBLIC_KEYS: JSON.stringify({
      players: [],
      yeses: [],
      services: { accounts: [], features: [], game: [], operator: [], publisher: [], release: [] },
    }),
  });

  expect(settings.kind).toBe('settings');
});

test('it refuses a malformed accounts URL when configured', () => {
  expect(
    readSettings('game', {
      REPLAY_URL: 'http://localhost',
      KEYS_URL: 'http://localhost',
      ACCOUNTS_URL: 'wrong',
    }),
  ).toStrictEqual({ kind: 'refused', field: 'ACCOUNTS_URL', message: 'is not a URL' });
});
