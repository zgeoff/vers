import { expect, test } from 'bun:test';
import { APP_NUMBER } from '@vers/game-contract/constants';
import { createFeatureClient } from './create-feature-client';

function setupTest() {
  const requests: Array<unknown> = [];
  const replies: Array<Response> = [];

  const client = createFeatureClient({
    url: 'http://web.test/api/features',
    send: async (request) => {
      const body: unknown = await request.json();

      requests.push({ url: request.url, app: request.headers.get('x-vers-app'), body });

      return replies.shift() ?? new Response(null, { status: 503 });
    },
    clock: { schedule: () => () => {} },
  });

  return { client, replies, requests };
}

test('it sends one call to the features service and returns its answer', async () => {
  const ctx = setupTest();

  ctx.replies.push(Response.json({ json: { kind: 'answered', answer: { offers: [] } } }));

  const sent = { feature: 'shop', name: 'listOffers', avatarID: 'a', input: { afterID: null } };

  const answer = await ctx.client.call(sent);

  expect(answer).toStrictEqual({
    kind: 'answered',
    value: { kind: 'answered', answer: { offers: [] } },
  });

  expect(ctx.requests).toStrictEqual([
    {
      url: 'http://web.test/api/features/callFeature',
      app: String(APP_NUMBER),
      body: { json: sent },
    },
  ]);
});

test('it answers no-answer to a reply that breaks the contract', async () => {
  const ctx = setupTest();

  ctx.replies.push(Response.json({ json: { kind: 'paid' } }));

  const answer = await ctx.client.call({ feature: 'shop', name: 'a', avatarID: 'a', input: null });

  expect(answer).toStrictEqual({ kind: 'no-answer' });
});
