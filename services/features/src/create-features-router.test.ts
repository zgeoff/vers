import { expect, test } from 'bun:test';
import { createPlayerRoutes } from '@vers/service-http';
import { createFeaturesRouter } from './create-features-router';

function setupTest() {
  const calls: Array<unknown> = [];

  const router = createFeaturesRouter({
    call: (player, sent) => {
      calls.push({ player, sent });

      return Promise.resolve({ kind: 'answered', answer: null });
    },
  });

  const routes = createPlayerRoutes(router);

  const send = (input: unknown) => {
    const request = new Request('http://features/players/callFeature', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ json: input }),
    });

    const player = { accountID: 'ada', sessionID: 'first', use: 'play' } as const;

    return routes.handlePlayerCall(request, player);
  };

  return { calls, send };
}

test('it hands a call to the features for the player that the link found', async () => {
  const ctx = setupTest();
  const sent = { feature: 'shop', name: 'listOffers', avatarID: 'a', input: { afterID: null } };

  const reply = await ctx.send(sent);

  await expect(reply.json()).resolves.toStrictEqual({ json: { kind: 'answered', answer: null } });

  expect(ctx.calls).toStrictEqual([
    { player: { accountID: 'ada', sessionID: 'first', use: 'play' }, sent },
  ]);
});

test('it refuses a call that names an account of its own', async () => {
  const ctx = setupTest();

  const reply = await ctx.send({
    feature: 'shop',
    name: 'listOffers',
    avatarID: 'a',
    input: null,
    accountID: 'ben',
  });

  expect(reply.status).toBe(400);
  expect(ctx.calls).toStrictEqual([]);
});
