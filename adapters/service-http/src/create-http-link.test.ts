import { expect, onTestFinished, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { ORPCError, os } from '@orpc/server';
import { signServiceToken } from '@vers/caller';
import { ReplacedError } from '@vers/sqlite';
import { createInMemoryLogs } from '@vers/test-utils/bun';
import { createHTTPLink } from './create-http-link';
import { createServiceRoutes } from './routes/create-service-routes';

function setupTest() {
  const pair = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { format: 'pem', type: 'spki' },
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
  });

  const reported: Array<unknown> = [];
  const logs = createInMemoryLogs({ lowestLevel: 'info' });

  const http = createHTTPLink({
    clock: { now: () => 100_000 },
    hostname: '127.0.0.1',
    reportError: (error) => {
      reported.push(error);
    },
    settings: {
      service: 'keys',
      port: 0,
      release: 'test',
      file: ':memory:',
      fightsAtOnce: 1,
      threads: 1,
      publicKeys: {
        players: [],
        yeses: [],
        services: { game: [pair.publicKey], features: [], operator: [], release: [], web: [] },
      },
      root: new Uint8Array(),
      urls: {},
    },
  });

  const callHandler = async (handle: () => unknown) => {
    const routes = createServiceRoutes({ read: os.handler(handle) }, { read: ['game'] });

    const listener = await http.link.open(routes);

    onTestFinished(listener.stop);

    const token = await signServiceToken({
      from: 'game',
      to: 'keys',
      privateKey: pair.privateKey,
      nowMs: 100_000,
    });

    const reply = await fetch(new URL('/services/read', http.readURL()), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    });

    return reply.status;
  };

  return { callHandler, logs, reported };
}

test('it logs and reports a failure that its reply says nothing about', async () => {
  const ctx = setupTest();

  const error = new Error('disk full');

  const status = await ctx.callHandler(() => {
    throw error;
  });

  expect({ status, reported: ctx.reported, logged: ctx.logs.records }).toStrictEqual({
    status: 500,
    reported: [error],
    logged: [
      expect.objectContaining({
        category: ['vers', 'keys'],
        level: 'error',
        rawMessage: 'A call failed',
        properties: { path: '/services/read', error },
      }),
    ],
  });
});

test.each([
  { title: 'a refusal', error: new ORPCError('BAD_REQUEST'), status: 400 },
  { title: 'a file that a newer process has', error: new ReplacedError(), status: 503 },
])('it reports nothing for $title', async (row) => {
  const ctx = setupTest();

  const status = await ctx.callHandler(() => {
    throw row.error;
  });

  expect({ status, reported: ctx.reported, logged: ctx.logs.records }).toStrictEqual({
    status: row.status,
    reported: [],
    logged: [],
  });
});

test('it reports a result that no reply can hold', async () => {
  const ctx = setupTest();

  const status = await ctx.callHandler(() => ({
    get row() {
      throw new Error('failed reading row');
    },
  }));

  const error = new Error('A call failed after its handler answered');

  expect({ status, reported: ctx.reported, logged: ctx.logs.records }).toStrictEqual({
    status: 500,
    reported: [error],
    logged: [
      expect.objectContaining({
        category: ['vers', 'keys'],
        level: 'error',
        rawMessage: 'A call failed',
        properties: { path: '/services/read', error },
      }),
    ],
  });
});
