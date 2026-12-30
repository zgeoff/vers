import { expect, test } from 'bun:test';
import { createClock } from './create-clock';
import { limitCall } from './limit-call';

test('it hands back a reply that comes before the limit', async () => {
  const clock = createClock(0);
  const reply = Promise.withResolvers<Response>();
  const send = limitCall(() => reply.promise, clock.schedule, 5000);
  const answer = send(new Request('http://game/'));

  clock.jump(4999);
  reply.resolve(new Response('just in time'));

  const response = await answer;
  const text = await response.text();

  expect(text).toBe('just in time');
});

test('it fails a call that has no reply at the limit', async () => {
  const clock = createClock(0);
  const send = limitCall(() => new Promise(() => {}), clock.schedule, 5000);
  const answer = send(new Request('http://game/'));

  clock.jump(5000);

  await expect(answer).rejects.toThrow('The call timed out');
});
