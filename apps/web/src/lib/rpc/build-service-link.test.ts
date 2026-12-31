import { expect, test } from 'bun:test';
import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { AccountsContract } from '@vers/accounts-contract';
import { accountsContract } from '@vers/accounts-contract';
import { buildContractMock } from '@vers/client-test-utils/orpc';
import * as db from '@vers/mock-services/db';
import { waitFor } from '@zgeoff/testing';
import { delay } from 'msw';
import { SimulatedClock } from 'xstate';
import { network } from '../../mocks/network';
import { buildServiceLink } from './build-service-link';
import { SERVICE_URLS } from './service-urls';
import type { ServiceLinkContext } from './types';

test('it resends a GET-declared procedure whose first attempt hangs past its bound and returns the answer that lands', async () => {
  const user = await db.userCollection.create({});

  const clock = new SimulatedClock();

  const mockUser = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    resolveContext: () => ({}),
  }).user;

  let callCount = 0;

  network.use(
    mockUser.getCurrentUser.handler(async () => {
      callCount += 1;

      if (callCount === 1) {
        await delay('infinite');
      }

      return user;
    }),
  );

  const client: RouterContractClient<AccountsContract, ServiceLinkContext> = createORPCClient(
    buildServiceLink('accounts', accountsContract, { clock }),
  );

  const pending = client.user.getCurrentUser({}, { context: { actingUserID: user.id } });

  await waitFor(() => {
    expect(callCount).toBe(1);
  });

  clock.increment(2000);

  const result = await pending;

  expect(result).toMatchObject({ id: user.id });
  expect(callCount).toBe(2);
});

test('it sends a mutating procedure once and reports SERVICE_UNAVAILABLE when that attempt hangs past the whole budget', async () => {
  const clock = new SimulatedClock();

  const mockUser = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    resolveContext: () => ({}),
  }).user;

  let callCount = 0;

  network.use(
    mockUser.updateEmail.handler(async () => {
      callCount += 1;

      await delay('infinite');

      return { updatedID: 'never' };
    }),
  );

  const client: RouterContractClient<AccountsContract, ServiceLinkContext> = createORPCClient(
    buildServiceLink('accounts', accountsContract, { clock }),
  );

  const pending = client.user.updateEmail(
    { email: 'new@vers.test' },
    { context: { actingUserID: 'user-1' } },
  );

  await waitFor(() => {
    expect(callCount).toBe(1);
  });

  clock.increment(24_000);

  await expect(pending).rejects.toMatchObject({ code: 'SERVICE_UNAVAILABLE' });

  expect(callCount).toBe(1);
});
