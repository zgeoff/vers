import { expect, test } from 'bun:test';
import { HttpResponse, http } from 'msw';
import { SERVICE_URLS } from '../../lib/rpc/service-urls';
import { network } from '../../mocks/network';
import { buildFormData } from '../../test-utils/build-form-data';
import { createTestPlayerAccounts } from '../../test-utils/create-test-player-accounts';
import { withRequestContext } from '../../test-utils/with-request-context';
import { runAppSignIn } from './run-app-sign-in';

async function setupTest() {
  const accounts = await createTestPlayerAccounts();

  return {
    accounts,
    link: {
      challenge: 'c'.repeat(43),
      redirectAddress: 'http://127.0.0.1:4000/back',
      state: 's'.repeat(22),
    },
    cookies: { en_session: { accessToken: 'a', refreshToken: 'browser-token', sessionID: 's' } },
  };
}

test('it sends the browser back to the app with a code and the state of the app', async () => {
  const ctx = await setupTest();

  const code = 'k'.repeat(43);
  const sent: Array<unknown> = [];

  network.use(
    http.post(`${SERVICE_URLS.accounts}/services/createAppCode`, async (info) => {
      const body: unknown = await info.request.json();

      sent.push(body);

      return HttpResponse.json({ json: { kind: 'code', code } });
    }),
  );

  const promise = withRequestContext({ cookies: ctx.cookies }, () =>
    runAppSignIn(buildFormData(ctx.link), ctx.accounts),
  );

  await expect(promise).rejects.toMatchObject({
    options: { href: `http://127.0.0.1:4000/back?code=${code}&state=${ctx.link.state}` },
  });

  expect(sent).toStrictEqual([
    {
      json: {
        refreshToken: 'browser-token',
        redirectAddress: ctx.link.redirectAddress,
        challenge: ctx.link.challenge,
      },
    },
  ]);
});

test('it asks a browser whose session ended to log in, and keeps the link', async () => {
  const ctx = await setupTest();

  network.use(
    http.post(`${SERVICE_URLS.accounts}/services/createAppCode`, () =>
      HttpResponse.json({ json: { kind: 'signed-out' } }),
    ),
  );

  const promise = withRequestContext({ cookies: ctx.cookies }, () =>
    runAppSignIn(buildFormData(ctx.link), ctx.accounts),
  );

  const page = `/app-sign-in?${new URLSearchParams(ctx.link).toString()}`;

  await expect(promise).rejects.toMatchObject({
    options: { href: `/login?${new URLSearchParams({ redirect: page }).toString()}` },
  });
});

test('it asks a browser with no session to log in, and calls nothing', async () => {
  const ctx = await setupTest();

  const sent: Array<string> = [];

  network.use(
    http.post(`${SERVICE_URLS.accounts}/services/createAppCode`, (info) => {
      sent.push(info.request.url);

      return HttpResponse.json({ json: { kind: 'signed-out' } });
    }),
  );

  const promise = withRequestContext({}, () => runAppSignIn(buildFormData(ctx.link), ctx.accounts));
  const page = `/app-sign-in?${new URLSearchParams(ctx.link).toString()}`;

  await expect(promise).rejects.toMatchObject({
    options: { href: `/login?${new URLSearchParams({ redirect: page }).toString()}` },
  });

  expect(sent).toStrictEqual([]);
});

test('it says that something went wrong when the accounts service sends no reply', async () => {
  const ctx = await setupTest();

  network.use(
    http.post(`${SERVICE_URLS.accounts}/services/createAppCode`, () => HttpResponse.error()),
  );

  const outcome = await withRequestContext({ cookies: ctx.cookies }, () =>
    runAppSignIn(buildFormData(ctx.link), ctx.accounts),
  );

  expect(outcome.value.error).toStrictEqual({ '': ['Something went wrong. Please try again.'] });
});

test('it makes no code for an address on another computer', async () => {
  const ctx = await setupTest();

  const formData = buildFormData({ ...ctx.link, redirectAddress: 'http://other.test:4000/back' });

  const outcome = await withRequestContext({ cookies: ctx.cookies }, () =>
    runAppSignIn(formData, ctx.accounts),
  );

  expect(outcome.value.error).toContainAllKeys(['redirectAddress']);
});
