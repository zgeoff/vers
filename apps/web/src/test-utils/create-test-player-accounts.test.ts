import { expect, test } from 'bun:test';
import { HttpResponse, http } from 'msw';
import { SERVICE_URLS } from '../lib/rpc/service-urls';
import { network } from '../mocks/network';
import { createTestPlayerAccounts } from './create-test-player-accounts';

test('it gives a client whose calls the test network answers', async () => {
  network.use(
    http.post(`${SERVICE_URLS.accounts}/services/readToken`, () =>
      HttpResponse.json({ json: { kind: 'signed-out' } }),
    ),
  );

  const accounts = await createTestPlayerAccounts();
  const answer = await accounts.readToken({ refreshToken: 'a', use: 'play' });

  expect(answer).toStrictEqual({ kind: 'signed-out' });
});
