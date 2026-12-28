import { expect, test } from 'bun:test';
import { createNetwork } from './create-network';

test('it fences outstanding calls before replacing a listener', async () => {
  const network = createNetwork();
  const pending = Promise.withResolvers<Response>();
  const endpoint = network.endpoint('game');
  const listener = endpoint.listen(() => pending.promise);

  const request = new Request(listener.url.href);

  const answer = network.send(request);

  endpoint.fence();

  const replacement = network.endpoint('game');

  replacement.listen(() => Promise.resolve(Response.json('new')));

  const interrupted = await answer;

  expect(interrupted.status).toBe(503);

  pending.resolve(Response.json('old'));

  await listener.stop();

  const current = await network.send(request);
  const body: unknown = await current.json();

  expect(body).toBe('new');

  const stale = await endpoint.send(request);

  expect(stale.status).toBe(503);
});
