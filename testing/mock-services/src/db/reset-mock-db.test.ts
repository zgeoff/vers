import { expect, test } from 'bun:test';
import { sessionCollection, userCollection } from './index';
import { resetMockDB } from './reset-mock-db';

test('it clears the collections it creates from the db barrel', async () => {
  await userCollection.create({});
  await sessionCollection.create({});

  resetMockDB();

  expect(userCollection.all()).toBeEmpty();
  expect(sessionCollection.all()).toBeEmpty();
});
