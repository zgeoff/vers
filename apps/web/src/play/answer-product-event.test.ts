import { expect, test } from 'bun:test';
import * as db from '@vers/mock-services/db';
import { createSignedInUser } from '../test-utils/create-signed-in-user';
import { withRequestContext } from '../test-utils/with-request-context';
import { answerProductEvent } from './answer-product-event';

async function setupTest() {
  const signedIn = await createSignedInUser();

  const send = async (body: string, origin = 'https://vers.test') => {
    const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
      answerProductEvent(
        new Request('https://vers.test/api/product-events', {
          method: 'POST',
          headers: { origin, 'content-type': 'application/json' },
          body,
        }),
        'https://vers.test',
      ),
    );

    return outcome.value.status;
  };

  const readRows = () =>
    db.productEventCollection.findMany((query) => query.where({ session_id: signedIn.sessionID }));

  return { signedIn, send, readRows };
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

test('it refuses an event from another site', async () => {
  const ctx = await setupTest();
  const status = await ctx.send('{"name":"session_started","properties":{}}', 'https://evil.test');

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
