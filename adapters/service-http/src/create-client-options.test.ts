import { expect, test } from 'bun:test';
import { createClientOptions } from './create-client-options';

function setupTest() {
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

  return { settings, clock: { now: () => 100_000 } };
}

test('it calls the root of the host that a setting with a path names', () => {
  const ctx = setupTest();
  const options = createClientOptions(ctx, 'keys');

  expect(options.origin).toBe('http://keys.internal:8080');
});

test('it hands a request and its time limit to the sender that the service starts with', async () => {
  const ctx = setupTest();

  const options = createClientOptions(
    {
      ...ctx,
      send: (request, timeoutMs) => Promise.resolve(Response.json([request.url, timeoutMs])),
    },
    'keys',
  );

  const response = await options.send(new Request('http://keys.internal:8080/rpc'), 2000);
  const sent = await response.json();

  expect(sent).toStrictEqual(['http://keys.internal:8080/rpc', 2000]);
});
