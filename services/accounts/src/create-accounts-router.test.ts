import { expect, onTestFinished, test } from 'bun:test';
import { accountsContract, qaContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { collectConformanceCases } from '@vers/test-utils';
import { createTestAccounts } from './test-utils/create-test-accounts';

async function setupTest() {
  const accounts = await createTestAccounts();

  onTestFinished(() => accounts.stop());

  return { app: accounts.app };
}

test('it passes every conformance case collected from its contract', async () => {
  const ctx = await setupTest();

  // the QA procedures answer FORBIDDEN before they validate input for a token without this scope
  const viewer = await createAnonymousViewer({ audience: 'service-accounts', scope: 'qa:seed' });

  const cases = collectConformanceCases(
    { ...accountsContract, qa: qaContract },
    {
      anonymousHeaders: { authorization: `Bearer ${viewer.token}` },
      authedSamples: {
        'session.deleteSession': { id: 'x' },
        'session.getSession': { id: 'x' },
        'session.getSessions': {},
        'user.changePassword': { password: 'ConformancePassw0rd', passwordVersion: 0 },
        'user.getCurrentUser': {},
        'user.updateEmail': { email: 'conformance@example.com' },
        'user.updateUser': { name: 'ConformanceName' },
      },
    },
  );

  for (const conformanceCase of cases) {
    await expect(conformanceCase.run(ctx.app)).toResolve();
  }
});
