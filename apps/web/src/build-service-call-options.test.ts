import { expect, mock, onTestFinished, test } from 'bun:test';
import invariant from 'tiny-invariant';
import { buildServiceCallOptions } from './build-service-call-options';
import { makeHungAttempt } from './test-utils/make-hung-attempt';

test('it gives up on a service that never answers once the time of the call is over', async () => {
  const hang = makeHungAttempt();

  const options = buildServiceCallOptions('http://accounts.test', 'unused', {
    readTrace: () => {},
    sendRequest: (_request, init) => {
      invariant(init.signal, 'the call carries its time limit');

      return hang(init.signal);
    },
  });

  const reply = options.send(new Request('http://accounts.test/services/user/getUser'), 20);

  await expect(reply).rejects.toMatchObject({ name: 'TimeoutError' });
});

test('it fails on a redirect, and sends the password to no other address', async () => {
  const answerOther = mock(() => new Response('{}'));
  const other = Bun.serve({ fetch: answerOther, hostname: '127.0.0.1', port: 0 });

  onTestFinished(() => other.stop(true));

  const accounts = Bun.serve({
    fetch: () => new Response(null, { status: 307, headers: { location: other.url.href } }),
    hostname: '127.0.0.1',
    port: 0,
  });

  onTestFinished(() => accounts.stop(true));

  const options = buildServiceCallOptions(accounts.url.href, 'unused', {
    readTrace: () => {},
    sendRequest: fetch,
  });

  const request = new Request(new URL('/services/user/createUser', accounts.url), {
    body: JSON.stringify({ password: 'placeholder-password' }),
    method: 'POST',
  });

  await expect(options.send(request, 1000)).toReject();

  expect(answerOther).not.toHaveBeenCalled();
});
