import { expect, onTestFinished, test } from 'bun:test';
import { accountsContract, qaContract } from '@vers/accounts-contract';
import { signServiceToken } from '@vers/caller';
import { collectConformanceCases } from '@vers/test-utils';
import { createTestAccounts } from './test-utils/create-test-accounts';

async function setupTest() {
  const accounts = await createTestAccounts();

  onTestFinished(() => accounts.stop());

  const token = await signServiceToken({
    from: 'web',
    to: 'accounts',
    nowMs: Date.now(),
    privateKey: accounts.keys.web.privateKey,
  });

  return { app: accounts.app, token };
}

test('it passes every conformance case collected from its contract', async () => {
  const ctx = await setupTest();

  const cases = collectConformanceCases(
    { ...accountsContract, qa: qaContract },
    {
      anonymousHeaders: { authorization: `Bearer ${ctx.token}` },
      authedSamples: {
        'session.deleteSession': { id: 'x' },
        'session.getSession': { id: 'x' },
        'session.getSessions': {},
        'user.changePassword': { password: 'ConformancePassw0rd', passwordVersion: 0 },
        'user.getCurrentUser': {},
        'user.updateEmail': { email: 'conformance@example.com' },
        'user.updateUser': { name: 'ConformanceName' },
      },
      rpcPrefix: '/services',
    },
  );

  for (const conformanceCase of cases) {
    await expect(conformanceCase.run(ctx.app)).toResolve();
  }
});
