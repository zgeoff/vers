import { expect, test } from 'bun:test';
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
