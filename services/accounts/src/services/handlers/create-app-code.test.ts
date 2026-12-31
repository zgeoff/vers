import { expect, onTestFinished, test } from 'bun:test';
import { seedSession } from '../../session/test-utils/seed-session';
import { queries } from '../../tables/queries';
import { createServiceCallers } from '../../test-utils/create-service-callers';
import { seedUser } from '../../test-utils/seed-user';
import { buildCodeHash } from '../build-code-hash';

test("it removes the session's expired codes when it makes another", async () => {
  const time = { nowMs: Date.now() };

  const ctx = await createServiceCallers(() => time.nowMs);

  onTestFinished(() => ctx.stop());

  const seeded = await seedUser(ctx);

  seedSession(ctx, { refreshToken: 'browser', userID: seeded.user.id, verified: true });

  const input = {
    refreshToken: 'browser',
    redirectAddress: 'http://127.0.0.1:49152/signed-in',
    challenge: buildCodeHash('a-secret-that-only-the-program-knows-0123456789'),
  };

  await ctx.web.createAppCode(input);

  time.nowMs += 30_000;

  await ctx.web.createAppCode(input);

  time.nowMs += 30_000;

  await ctx.web.createAppCode(input);

  const rows = ctx.file.read(queries.selectFrom('accounts_app_codes').select('expires_at_ms'));

  expect(rows).toIncludeSameMembers([
    { expires_at_ms: time.nowMs + 30_000 },
    { expires_at_ms: time.nowMs + 60_000 },
  ]);
});
