import { expect, test } from 'bun:test';
import { accountsContract } from '@vers/accounts-contract';
import { buildContractMock } from '@vers/client-test-utils/orpc';
import { resolveSessionContext } from '@vers/mock-services';
import { network } from '../../mocks/network';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { accountsClient } from '../rpc/clients/accounts-client';
import { SERVICE_URLS } from '../rpc/service-urls';
import { readAuthSession } from './read-auth-session';
import { withRequiredSession } from './with-required-session';

function setupTest() {
  const mockUser = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: resolveSessionContext,
  }).user;

  return { mockUser };
}

test('it resolves the value of a call the service accepts', async () => {
  const signedIn = await createSignedInUser();

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    withRequiredSession(() => accountsClient.user.getCurrentUser({})),
  );

  expect(outcome.value.id).toBe(signedIn.userID);
});

test('it signs the caller out and redirects to login when the service rejects the session as unauthorized', async () => {
  const ctx = setupTest();

  const signedIn = await createSignedInUser();

  network.use(
    ctx.mockUser.getCurrentUser.handler((opts) => {
      throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
    }),
  );

  const outcome = await withRequestContext(
    { cookies: signedIn.cookies, url: 'http://localhost/account' },
    async () => {
      const promise = withRequiredSession(() => accountsClient.user.getCurrentUser({}));

      await expect(promise).rejects.toMatchObject({
        options: { href: '/login?redirect=%2Faccount' },
      });

      return readAuthSession();
    },
  );

  expect(outcome.value).toStrictEqual({});
});

test('it redirects a server function call that loses its session back to the page that made it', async () => {
  const ctx = setupTest();

  const signedIn = await createSignedInUser();

  network.use(
    ctx.mockUser.getCurrentUser.handler((opts) => {
      throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
    }),
  );

  const outcome = await withRequestContext(
    {
      cookies: signedIn.cookies,
      headers: { referer: 'http://localhost/account/change-email' },
      url: 'http://localhost/_serverFn/abc123',
    },
    () =>
      withRequiredSession(() => accountsClient.user.getCurrentUser({})).catch(
        (error: unknown) => error,
      ),
  );

  expect(outcome.value).toMatchObject({
    options: { href: '/login?redirect=%2Faccount%2Fchange-email' },
  });
});

test('it rethrows a service fault and keeps the caller signed in', async () => {
  const ctx = setupTest();

  const signedIn = await createSignedInUser();

  network.use(
    ctx.mockUser.getCurrentUser.handler(() => {
      throw new Error('the accounts service is unreachable');
    }),
  );

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, async () => {
    const promise = withRequiredSession(() => accountsClient.user.getCurrentUser({}));

    await expect(promise).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });

    return readAuthSession();
  });

  expect(outcome.value).toContainEntry(['sessionID', signedIn.sessionID]);
});

test('it rethrows a declared error other than unauthorized and keeps the caller signed in', async () => {
  const ctx = setupTest();

  const signedIn = await createSignedInUser();

  network.use(
    ctx.mockUser.updateEmail.handler((opts) => {
      throw opts.errors.CONFLICT({ data: { field: 'email' } });
    }),
  );

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, async () => {
    const promise = withRequiredSession(() =>
      accountsClient.user.updateEmail({ email: 'grace@example.com' }),
    );

    await expect(promise).rejects.toMatchObject({ code: 'CONFLICT' });

    return readAuthSession();
  });

  expect(outcome.value).toContainEntry(['sessionID', signedIn.sessionID]);
});
