import { expect, onTestFinished, test } from 'bun:test';
import type { ContentAnswer } from '@vers/play/contract';
import { exportPKCS8, generateKeyPair } from 'jose';
import { createToolsClient } from './create-tools-client';

type Content = Extract<ContentAnswer, { kind: 'found' }>['content'];

async function setupTest() {
  const keys = await generateKeyPair('Ed25519', { extractable: true });
  const privateKey = await exportPKCS8(keys.privateKey);

  const requests: Array<unknown> = [];
  const replies: Array<Response> = [];

  const server = Bun.serve({
    port: 0,
    hostname: '127.0.0.1',
    fetch: async (request) => {
      const body = await request.text();

      requests.push([new URL(request.url).pathname, body]);

      return replies.shift() ?? new Response(null, { status: 503 });
    },
  });

  onTestFinished(() => server.stop(true));

  const client = createToolsClient(
    {
      from: 'operator',
      origin: server.url.origin,
      privateKey,
      clock: { now: () => 100_000 },
      send: (request, timeoutMs) => {
        requests.push(timeoutMs);

        return fetch(request);
      },
      readTrace: () => {},
    },
    (value): value is Content => 'contentVersion' in value,
  );

  return { client, replies, requests };
}

test('it reads the live content, and waits as long as the slowest call needs', async () => {
  const ctx = await setupTest();

  const content = { contentVersion: '3' };

  ctx.replies.push(Response.json({ json: { kind: 'found', content } }));

  const answer: unknown = await ctx.client.content.readContent(null);

  expect({ answer, requests: ctx.requests }).toStrictEqual({
    answer: { kind: 'found', content },
    requests: [40_000, ['/services/readContent', '{"json":{"version":null}}']],
  });
});

test('it finds no content under a number that was never published', async () => {
  const ctx = await setupTest();

  ctx.replies.push(Response.json({ json: { kind: 'not-found' } }));

  await expect(ctx.client.content.readContent('9')).resolves.toStrictEqual({ kind: 'not-found' });
});

test('it throws when the game sends content with no version', async () => {
  const ctx = await setupTest();

  ctx.replies.push(Response.json({ json: { kind: 'found', content: {} } }));

  await expect(ctx.client.content.readContent(null)).rejects.toThrow(
    'The game sent content with no contentVersion',
  );
});

test('it throws when the game sends no reply', async () => {
  const ctx = await setupTest();

  await expect(ctx.client.content.readLive()).rejects.toThrow('game failed readLive (503)');
});
