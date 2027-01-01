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

test('it reads how many fights the game sends at once, and no number of threads', () => {
  const pair = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { format: 'pem', type: 'spki' },
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
  });

  const services = { game: [pair.publicKey], features: [], web: [], release: [], operator: [] };
  const publicKeys = { players: [], yeses: [], services };

  const urls = {
    REPLAY_URL: 'http://replay.test',
    ACCOUNTS_URL: 'http://accounts.test',
    KEYS_URL: 'http://keys.test',
  };

  const settings = readSettings('game', {
    ...urls,
    PORT: '8888',
    FILE: '/data/game.db',
    FIGHTS_AT_ONCE: '4',
    THREADS: '3',
    PUBLIC_KEYS: JSON.stringify(publicKeys),
    SIGNING_KEY: pair.privateKey,
  });

  expect(settings).toStrictEqual({
    kind: 'settings',
    settings: {
      service: 'game',
      port: 8888,
      file: '/data/game.db',
      release: 'local',
      publicKeys,
      threads: 1,
      fightsAtOnce: 4,
      root: new Uint8Array(),
      urls,
      signingKey: pair.privateKey,
    },
  });
});

test('it reads how many threads replay has, and no file or number of fights', () => {
  const services = { game: [], features: [], web: [], release: [], operator: [] };
  const publicKeys = { players: [], yeses: [], services };

  const settings = readSettings('replay', {
    PORT: '8888',
    FILE: '/data/other.db',
    FIGHTS_AT_ONCE: '4',
    THREADS: '3',
    PUBLIC_KEYS: JSON.stringify(publicKeys),
  });

  expect(settings).toStrictEqual({
    kind: 'settings',
    settings: {
      service: 'replay',
      port: 8888,
      file: 'replay.db',
      release: 'local',
      publicKeys,
      threads: 3,
      fightsAtOnce: 1,
      root: new Uint8Array(),
      urls: {},
    },
  });
});

test('it reads the settings that accounts alone has', () => {
  const services = { game: [], features: [], web: [], release: [], operator: [] };
  const publicKeys = { players: [], yeses: [], services };

  const accounts = {
    API_IDENTIFIER: 'https://vers.test/',
    EMAIL_FROM: 'noreply@vers.test',
    JWT_SIGNING_PRIVKEY: 'the key for user tokens',
    PLAYER_TOKEN_SIGNING_KEY: 'the key for player tokens',
    RESEND_API_KEY: 'the key for email',
    YES_SIGNING_KEY: 'the key for yeses',
  };

  const settings = readSettings('accounts', {
    ...accounts,
    LOOT_ROOT: 'not for accounts',
    PORT: '8888',
    PUBLIC_KEYS: JSON.stringify(publicKeys),
  });

  expect(settings).toStrictEqual({
    kind: 'settings',
    settings: {
      service: 'accounts',
      port: 8888,
      file: 'accounts.db',
      release: 'local',
      publicKeys,
      threads: 1,
      fightsAtOnce: 1,
      root: new Uint8Array(),
      urls: {},
      accounts,
    },
  });
});

test.each(['PLAYER_TOKEN_SIGNING_KEY', 'YES_SIGNING_KEY'])(
  'it refuses to start accounts without %s',
  (field) => {
    const settings = readSettings('accounts', {
      API_IDENTIFIER: 'https://vers.test/',
      EMAIL_FROM: 'noreply@vers.test',
      JWT_SIGNING_PRIVKEY: 'the key for user tokens',
      PLAYER_TOKEN_SIGNING_KEY: 'the key for player tokens',
      PORT: '8888',
      PUBLIC_KEYS: JSON.stringify({
        players: [],
        yeses: [],
        services: { game: [], features: [], web: [], release: [], operator: [] },
      }),
      RESEND_API_KEY: 'the key for email',
      YES_SIGNING_KEY: 'the key for yeses',
      [field]: undefined,
    });

    expect(settings).toStrictEqual({ kind: 'refused', field, message: 'missing' });
  },
);

test("it reads the settings of a service whose signing key is one of the service's own", () => {
  const pair = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { format: 'pem', type: 'spki' },
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
  });

  const services = { game: [], features: [pair.publicKey], web: [], release: [], operator: [] };
  const publicKeys = { players: [], yeses: [], services };

  const settings = readSettings('features', {
    GAME_URL: 'http://localhost:8080',
    PORT: '8888',
    PUBLIC_KEYS: JSON.stringify(publicKeys),
    SIGNING_KEY: pair.privateKey,
  });

  expect(settings).toStrictEqual({
    kind: 'settings',
    settings: {
      service: 'features',
      port: 8888,
      file: 'features.db',
      release: 'local',
      publicKeys,
      threads: 1,
      fightsAtOnce: 1,
      root: new Uint8Array(),
      urls: { GAME_URL: 'http://localhost:8080' },
      signingKey: pair.privateKey,
    },
  });
});

test("it refuses the service's own signing key with a line before it", () => {
  const pair = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { format: 'pem', type: 'spki' },
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
  });

  const services = { game: [], features: [pair.publicKey], web: [], release: [], operator: [] };

  const settings = readSettings('features', {
    GAME_URL: 'http://localhost:8080',
    PORT: '8888',
    PUBLIC_KEYS: JSON.stringify({ players: [], yeses: [], services }),
    SIGNING_KEY: `\n${pair.privateKey}`,
  });

  expect(settings).toMatchObject({ kind: 'refused', field: 'SIGNING_KEY' });
});

test.each([
  {
    title: "another service's",
    privateKey: generateKeyPairSync('ed25519').privateKey.export({ format: 'pem', type: 'pkcs8' }),
  },
  { title: 'a malformed', privateKey: 'not a key' },
])('it refuses $title signing key, and never prints it', (row) => {
  const settings = readSettings('features', {
    GAME_URL: 'http://localhost:8080',
    PORT: '8888',
    PUBLIC_KEYS: JSON.stringify({
      players: [],
      yeses: [],
      services: { game: [], features: [], web: [], release: [], operator: [] },
    }),
    SIGNING_KEY: row.privateKey,
  });

  expect(settings).toStrictEqual({
    kind: 'refused',
    field: 'SIGNING_KEY',
    message: "is no key that PUBLIC_KEYS lists as this service's",
  });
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
