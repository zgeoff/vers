import { expect, test } from 'bun:test';
import * as db from '@vers/mock-services/db';
import * as jose from 'jose';
import { HttpResponse, http } from 'msw';
import { SERVICE_URLS } from '../lib/rpc/service-urls';
import { network } from '../mocks/network';
import { createSignedInUser } from '../test-utils/create-signed-in-user';
import { createTestPlayerAccounts } from '../test-utils/create-test-player-accounts';
import { withRequestContext } from '../test-utils/with-request-context';
import { answerProductEvent } from './answer-product-event';

async function setupTest() {
  const signedIn = await createSignedInUser();
  const accounts = await createTestPlayerAccounts();

  const send = async (body: string, headers: Record<string, string> = {}) => {
    const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
      answerProductEvent(
        new Request('https://vers.test/api/product-events', {
          method: 'POST',
          headers: { origin: 'https://vers.test', 'content-type': 'application/json', ...headers },
          body,
        }),
        { address: 'https://vers.test', accounts },
      ),
    );

    return outcome.value.status;
  };

  return {
    signedIn,
    send,
    readRows: (sessionID = signedIn.sessionID) =>
      db.productEventCollection.findMany((query) => query.where({ session_id: sessionID })),

    // what the accounts service says of the app's session
    answerApp: (answer: object) => {
      network.use(
        http.post(`${SERVICE_URLS.accounts}/services/readToken`, () =>
          HttpResponse.json({ json: answer }),
        ),
      );
    },
  };
}

test('it delivers the event for the account that the site has signed in', async () => {
  const ctx = await setupTest();

  const status = await ctx.send(
    '{"name":"activity_started","properties":{"activityID":"fight-1","nodeID":"0_0","userID":"mallory"}}',
  );

  const rows = ctx.readRows();

  expect(status).toBe(204);

  expect(rows).toStrictEqual([
    expect.objectContaining({
      activity_id: 'fight-1',
      event_name: 'activity_started',
      node_id: '0_0',
      user_id: ctx.signedIn.userID,
    }),
  ]);
});

test('it delivers the event of the desktop app for the session in its header', async () => {
  const ctx = await setupTest();

  const sessionID = crypto.randomUUID();

  const token = new jose.UnsecuredJWT({ sid: sessionID }).encode();

  ctx.answerApp({ kind: 'token', token, accountID: 'ada', expiresAtMs: 5 });

  const status = await ctx.send('{"name":"session_started","properties":{}}', {
    origin: '',
    authorization: 'Bearer app-token',
  });

  const rows = ctx.readRows(sessionID);

  expect(status).toBe(204);

  expect(rows).toStrictEqual([
    expect.objectContaining({ event_name: 'session_started', user_id: 'ada' }),
  ]);
});

test('it drops the event of an app that is signed out', async () => {
  const ctx = await setupTest();

  const before = db.productEventCollection.findMany().length;

  ctx.answerApp({ kind: 'signed-out' });

  const status = await ctx.send('{"name":"session_started","properties":{}}', {
    origin: '',
    authorization: 'Bearer app-token',
  });

  const after = db.productEventCollection.findMany().length;

  expect([status, after]).toStrictEqual([204, before]);
});

test('it refuses a header of another site that came with a cookie', async () => {
  const ctx = await setupTest();

  const status = await ctx.send('{"name":"session_started","properties":{}}', {
    origin: 'https://evil.test',
    cookie: 'en_session=sealed',
    authorization: 'Bearer app-token',
  });

  expect(status).toBe(403);
});

test('it refuses an event from another site', async () => {
  const ctx = await setupTest();

  const status = await ctx.send('{"name":"session_started","properties":{}}', {
    origin: 'https://evil.test',
  });

  const rows = ctx.readRows();

  expect(status).toBe(403);
  expect(rows).toBeArrayOfSize(0);
});

test('it refuses an event that is not on the list', async () => {
  const ctx = await setupTest();
  const status = await ctx.send('{"name":"password_typed","properties":{}}');

  const rows = ctx.readRows();

  expect(status).toBe(400);
  expect(rows).toBeArrayOfSize(0);
});

test('it refuses a body that is too long', async () => {
  const ctx = await setupTest();
  const status = await ctx.send(' '.repeat(4097));

  expect(status).toBe(413);
});
