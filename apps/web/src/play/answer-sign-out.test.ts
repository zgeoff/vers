import { expect, test } from 'bun:test';
import * as db from '@vers/mock-services/db';
import { HttpResponse, http } from 'msw';
import { SERVICE_URLS } from '../lib/rpc/service-urls';
import { network } from '../mocks/network';
import { createSignedInUser } from '../test-utils/create-signed-in-user';
import { withRequestContext } from '../test-utils/with-request-context';
import { answerSignOut } from './answer-sign-out';

async function setupTest() {
  const signedIn = await createSignedInUser();

  const signOut = (accountID: string, origin = 'https://vers.test') =>
    withRequestContext({ cookies: signedIn.cookies }, async () => {
      const request = new Request('https://vers.test/api/sign-out', {
        method: 'POST',
        headers: { origin, 'content-type': 'application/json' },
        body: JSON.stringify({ accountID }),
      });

      const answer = await answerSignOut(request, 'https://vers.test');

      return answer.status;
    });

  const hasSession = () =>
    db.sessionCollection.findFirst((query) => query.where({ id: signedIn.sessionID })) !==
    undefined;

  return { ...signedIn, signOut, hasSession };
}

test('it deletes the session and its cookie', async () => {
  const ctx = await setupTest();
  const outcome = await ctx.signOut(ctx.user.id);

  expect(outcome.value).toBe(204);
  expect(outcome.cookies['en_session']).toBeUndefined();
  expect(ctx.hasSession()).toBeFalse();
});

test('it leaves the session of another account alone', async () => {
  const ctx = await setupTest();
  const outcome = await ctx.signOut('somebody-else');

  expect(outcome.value).toBe(204);
  expect(outcome.cookies['en_session']).toStrictEqual(ctx.cookies['en_session']);
  expect(ctx.hasSession()).toBeTrue();
});

test('it refuses a call from another site', async () => {
  const ctx = await setupTest();
  const outcome = await ctx.signOut(ctx.user.id, 'https://evil.test');

  expect(outcome.value).toBe(403);
  expect(ctx.hasSession()).toBeTrue();
});

test('it refuses a call that names no account', async () => {
  const ctx = await setupTest();
  const outcome = await ctx.signOut('');

  expect(outcome.value).toBe(400);
  expect(ctx.hasSession()).toBeTrue();
});

test('it keeps the player signed in when the session cannot be deleted', async () => {
  const ctx = await setupTest();

  network.use(
    http.post(`${SERVICE_URLS.accounts}/services/session/deleteSession`, () =>
      HttpResponse.error(),
    ),
  );

  await expect(ctx.signOut(ctx.user.id)).rejects.toBeInstanceOf(Error);

  expect(ctx.hasSession()).toBeTrue();
});
