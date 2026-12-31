import { expect, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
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
      services: { game: [], features: [], web: [], release: [], operator: [] },
    }),
  });

  expect(settings).toMatchObject({ kind: 'refused', field: 'FIGHTS_AT_ONCE' });
});

test('it refuses a private key in a list of public ones, and never prints it', () => {
  const pair = generateKeyPairSync('ed25519');

  const settings = readSettings('replay', {
    PORT: '8888',
    PUBLIC_KEYS: JSON.stringify({
      players: [pair.privateKey.export({ format: 'pem', type: 'pkcs8' })],
      yeses: [],
      services: { game: [], features: [], web: [], release: [], operator: [] },
    }),
  });

  expect(settings).toStrictEqual({
    kind: 'refused',
    field: 'PUBLIC_KEYS',
    message: 'expected Ed25519 public keys alone',
  });
});

test.each([
  { place: 'the callers', names: {}, callers: { 'a private key': [] } },
  { place: 'the lists', names: { 'a private key': [] }, callers: {} },
])('it refuses an unknown name among $place, and never prints it', (row) => {
  const services = { game: [], features: [], web: [], release: [], operator: [], ...row.callers };

  const settings = readSettings('replay', {
    PORT: '8888',
    PUBLIC_KEYS: JSON.stringify({ players: [], yeses: [], services, ...row.names }),
  });

  expect(settings).toStrictEqual({
    kind: 'refused',
    field: 'PUBLIC_KEYS',
    message: 'expected the lists that the service knows, and no other name',
  });
});

test.each([
  { title: 'no', url: undefined },
  { title: 'a malformed', url: 'wrong' },
])('it refuses to start the game with $title accounts URL', (row) => {
  expect(
    readSettings('game', {
      REPLAY_URL: 'http://localhost',
      KEYS_URL: 'http://localhost',
      ACCOUNTS_URL: row.url,
    }),
  ).toStrictEqual({ kind: 'refused', field: 'ACCOUNTS_URL', message: 'is not a URL' });
});
