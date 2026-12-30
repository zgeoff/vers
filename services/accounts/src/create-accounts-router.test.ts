import { expect, test } from 'bun:test';
import { accountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer, createTestDB } from '@vers/service-test-utils/bun';
import { collectConformanceCases } from '@vers/test-utils';
import { createAccountsService } from './create-accounts-service';
import { createIdleEmailQueue } from './test-utils/create-idle-email-queue';

async function setupTest() {
  const db = await createTestDB();
  const service = await createAccountsService({ db: db.db, emailQueue: createIdleEmailQueue() });

  return { app: service.app, [Symbol.asyncDispose]: db[Symbol.asyncDispose] };
}

test('it passes every conformance case collected from its contract', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const cases = collectConformanceCases(accountsContract, {
    anonymousHeaders: { authorization: `Bearer ${viewer.token}` },
    authedSamples: {
      'session.deleteSession': { id: 'x' },
      'session.getSession': { id: 'x' },
      'session.getSessions': {},
      'user.changePassword': { password: 'ConformancePassw0rd' },
      'user.getCurrentUser': {},
      'user.updateEmail': { email: 'conformance@example.com' },
      'user.updateUser': { name: 'ConformanceName' },
    },
  });

  for (const conformanceCase of cases) {
    await expect(conformanceCase.run(ctx.app)).toResolve();
  }
});
