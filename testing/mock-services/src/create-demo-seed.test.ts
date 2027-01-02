import { expect, test } from 'bun:test';
import { createDemoSeed } from './create-demo-seed';
import { userCollection } from './db';

test('it creates the account that a browser test logs in with', async () => {
  await createDemoSeed();

  expect(
    userCollection.findFirst((query) => query.where({ email: 'demo@vers.test' })),
  ).toMatchObject({ password: 'password123', username: 'demo' });
});
