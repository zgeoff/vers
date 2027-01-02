import { expect, onTestFinished, test } from 'bun:test';
import { exportPKCS8, generateKeyPair } from 'jose';
import { createFightsClient } from './create-fights-client';

test('it reads the page of fights after the one it names', async () => {
  const keys = await generateKeyPair('Ed25519', { extractable: true });

  const requests: Array<unknown> = [];
  const page = { fights: [{ entryID: 'b', avatarID: 'sage', end: 'left' }], nextID: null };

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: async (request) => {
      const body = await request.text();

      requests.push([new URL(request.url).pathname, body]);

      return Response.json({ json: page });
    },
  });

  onTestFinished(() => server.stop(true));

  const client = createFightsClient({
    from: 'operator',
    origin: server.url.origin,
    privateKey: await exportPKCS8(keys.privateKey),
    clock: { now: () => 100_000 },
    send: (request) => fetch(request),
    readTrace: () => {},
  });

  const answer: unknown = await client.list({ afterID: 'a' });

  expect({ answer, requests }).toStrictEqual({
    answer: page,
    requests: [['/services/listFights', '{"json":{"afterID":"a"}}']],
  });
});
