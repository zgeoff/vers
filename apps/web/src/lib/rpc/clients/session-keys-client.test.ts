import { expect, test } from 'bun:test';
import { accountsContract } from '@vers/accounts-contract';
import { buildContractMock } from '@vers/client-test-utils/orpc';
import { resolveTestSigningKeySet } from '@vers/mock-services';
import { network } from '../../../mocks/network';
import { SERVICE_URLS } from '../service-urls';
import { sessionKeysClient } from './session-keys-client';

test('it attaches a traceparent header to the outbound getSigningKeys call', async () => {
  const mockSession = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: () => ({}),
  }).session;

  const observedTraceparents: Array<string | null> = [];

  network.use(
    mockSession.getSigningKeys.handler(async (args) => {
      observedTraceparents.push(args.request.headers.get('traceparent'));

      const published = await resolveTestSigningKeySet();

      return published.keySet;
    }),
  );

  await sessionKeysClient.getSigningKeys({});

  const [observedTraceparent] = observedTraceparents;

  expect(observedTraceparent).toMatch(/^00-[0-9a-f]{32}-[0-9a-f]{16}-01$/u);
});
