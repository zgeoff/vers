import { expect, onTestFinished, test } from 'bun:test';
import { createClientOptions } from './create-client-options';

function setupTest() {
  const services = {
    features: [],
    game: [],
    operator: [],
    web: [],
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

test('it lets a call to the keys service finish while the service stops', async () => {
  const ctx = setupTest();
  const keys = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response('a key') });

  onTestFinished(() => keys.stop(true));

  const options = createClientOptions({ ...ctx, stopping: AbortSignal.abort() }, 'keys');

  const response = await options.send(new Request(keys.url.href), 2000);
  const key = await response.text();

  expect(key).toBe('a key');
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
