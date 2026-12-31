import { expect, test } from 'bun:test';
import { createTestDB } from '@vers/service-test-utils/bun';
import { seedPostgresVerification } from './seed-postgres-verification';

test('it stores the verification it returns, with each given field over its default', async () => {
  await using ctx = await createTestDB();

  const verification = await seedPostgresVerification(ctx.db, {
    secret: 'JBSWY3DP',
    target: 'user_1',
    type: '2fa',
  });

  expect(verification).toMatchObject({ secret: 'JBSWY3DP', target: 'user_1', type: '2fa' });

  await expect(
    ctx.db.selectFrom('verifications').selectAll().executeTakeFirstOrThrow(),
  ).resolves.toStrictEqual({ ...verification, type: '2fa' });
});
