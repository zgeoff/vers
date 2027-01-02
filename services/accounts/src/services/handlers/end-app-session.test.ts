import { expect, onTestFinished, test } from 'bun:test';
import { seedSession } from '../../session/test-utils/seed-session';
import { createServiceCallers } from '../../test-utils/create-service-callers';
import { readStoredSession } from '../../test-utils/read-stored-session';
import { seedUser } from '../../test-utils/seed-user';

async function setupTest() {
  const ctx = await createServiceCallers(() => Date.now());

  onTestFinished(() => ctx.stop());

  const seeded = await seedUser(ctx);

  return { ...ctx, user: seeded.user };
}

test("it ends the app's session, and keeps the browser's", async () => {
  const ctx = await setupTest();

  const browser = seedSession(ctx, {
    refreshToken: 'browser',
    userID: ctx.user.id,
    verified: true,
  });

  const app = seedSession(ctx, {
    kind: 'app',
    refreshToken: 'app',
    userID: ctx.user.id,
    verified: true,
  });

  const answer = await ctx.web.endAppSession({ refreshToken: 'app' });

  expect(answer).toStrictEqual({ kind: 'ended' });
  expect(readStoredSession(ctx.file, app.id)).toBeUndefined();
  expect(readStoredSession(ctx.file, browser.id)).toStrictEqual(browser);
});

test('it answers ended for a session that is already gone', async () => {
  const ctx = await setupTest();
  const answer = await ctx.web.endAppSession({ refreshToken: 'app' });

  expect(answer).toStrictEqual({ kind: 'ended' });
});

test("it leaves a browser's session alone", async () => {
  const ctx = await setupTest();

  const browser = seedSession(ctx, {
    refreshToken: 'browser',
    userID: ctx.user.id,
    verified: true,
  });

  await ctx.web.endAppSession({ refreshToken: 'browser' });

  expect(readStoredSession(ctx.file, browser.id)).toStrictEqual(browser);
});
