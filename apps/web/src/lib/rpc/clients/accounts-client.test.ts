import { expect, test } from 'bun:test';
import { isDefinedError, safe } from '@orpc/client';
import * as db from '@vers/mock-services/db';
import { accountsClient } from './accounts-client';

// `createIsomorphicFn`'s uncompiled fallback, which `bun test` runs with no Start compiler pass,
// always resolves to the `.server()` branch
test('it reads getCurrentUser through the isomorphic client against a mocked service', async () => {
  const user = await db.userCollection.create({
    email: 'clients-test@vers.test',
    name: 'Clients Test',
    username: 'clients-test',
  });

  const result = await accountsClient.user.getCurrentUser(
    {},
    { context: { actingUserID: user.id } },
  );

  expect(result).toStrictEqual({
    createdAt: user.createdAt,
    email: user.email,
    id: user.id,
    name: user.name,
    seed: user.seed,
    updatedAt: user.updatedAt,
    username: user.username,
  });
});

test('it reports the typed UNAUTHORIZED error for a signed-out call', async () => {
  const [error] = await safe(
    accountsClient.user.getCurrentUser({}, { context: { actingUserID: null } }),
  );

  const isKnownError = isDefinedError(error);
  const errorData = isKnownError ? error.data : null;

  expect(isKnownError).toBe(true);
  expect(errorData).toStrictEqual({ reason: 'missing-session' });
});
