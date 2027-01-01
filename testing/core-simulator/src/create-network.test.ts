import { expect, test } from 'bun:test';
import { createNetwork, isFenced } from './create-network';

test('it fences outstanding calls before replacing a listener', async () => {
  const network = createNetwork();
  const pending = Promise.withResolvers<Response>();
  const endpoint = network.endpoint('game');
  const listener = endpoint.listen(() => pending.promise);

  const request = new Request(listener.url.href);

  const answer = network.send(request);

  endpoint.fence();

  const offline = await network.send(request);

  expect(isFenced(offline)).toBe(true);

  const replacement = network.endpoint('game');

  replacement.listen(() => Promise.resolve(Response.json('new')));

  const interrupted = await answer;

  expect(interrupted.status).toBe(503);
  expect(isFenced(interrupted)).toBe(true);
  expect(isFenced(new Response(null, { status: 503 }))).toBe(false);

  pending.resolve(Response.json('old'));

  await listener.stop();

  const current = await network.send(request);

  expect(isFenced(current)).toBe(false);

  const body: unknown = await current.json();

  expect(body).toBe('new');

  const stale = await endpoint.send(request);

  expect(stale.status).toBe(503);
});

test('it says that a call is running until the call ends', async () => {
  const network = createNetwork();
  const pending = Promise.withResolvers<Response>();
  const listener = network.endpoint('game').listen(() => pending.promise);
  const answer = network.send(new Request(listener.url.href));
  const during = network.isCalling();

  pending.resolve(Response.json('ok'));

  await answer;

  expect([during, network.isCalling()]).toStrictEqual([true, false]);
});
