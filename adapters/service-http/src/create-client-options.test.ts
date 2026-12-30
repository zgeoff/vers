import { expect, test } from 'bun:test';
import { createClientOptions } from './create-client-options';

test('it calls the root of the host that a setting with a path names', () => {
  const services = {
    accounts: [],
    features: [],
    game: [],
    operator: [],
    publisher: [],
    release: [],
  };

  const settings = {
    service: 'game',
    port: 0,
    file: 'game.db',
    release: 'test',
    threads: 1,
    fightsAtOnce: 1,
    root: new Uint8Array(),
    signingKey: 'key',
    urls: { KEYS_URL: 'http://keys.internal:8080/health' },
    publicKeys: { players: [], yeses: [], services },
  } as const;

  const options = createClientOptions({ settings, clock: { now: () => 100_000 } }, 'keys');

  expect(options.origin).toBe('http://keys.internal:8080');
});
