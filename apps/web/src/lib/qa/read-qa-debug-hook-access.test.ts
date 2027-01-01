import { expect, test } from 'bun:test';
import { accountsContract } from '@vers/accounts-contract';
import { buildContractMock } from '@vers/client-test-utils/orpc';
import { resolveSessionContext } from '@vers/mock-services';
import { network } from '../../mocks/network';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { SERVICE_URLS } from '../rpc/service-urls';
import { readQADebugHookAccess } from './read-qa-debug-hook-access';

function setupTest() {
  const mockUser = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: resolveSessionContext,
  }).user;

  return { mockUser };
}

test('it grants access to a signed-in account on the QA domain', async () => {
  const signedIn = await createSignedInUser({ email: 'qa+hook-1@qa.versidle.com' });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    readQADebugHookAccess(),
  );

  expect(outcome.value).toBeTrue();
});

test('it refuses a signed-in account outside the QA domain', async () => {
  const signedIn = await createSignedInUser({ email: 'player@example.com' });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    readQADebugHookAccess(),
  );

  expect(outcome.value).toBeFalse();
});

test('it refuses a request with no session', async () => {
  const outcome = await withRequestContext({}, () => readQADebugHookAccess());

  expect(outcome.value).toBeFalse();
});

test('it refuses, rather than rejects, when the accounts service fails', async () => {
  const ctx = setupTest();

  const signedIn = await createSignedInUser({ email: 'qa+hook-2@qa.versidle.com' });

  network.use(
    ctx.mockUser.getCurrentUser.handler(() => {
      throw new Error('accounts service unreachable');
    }),
  );

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    readQADebugHookAccess(),
  );

  expect(outcome.value).toBeFalse();
});
