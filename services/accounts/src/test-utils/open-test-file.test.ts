import { expect, onTestFinished, test } from 'bun:test';
import { openTestFile } from './open-test-file';
import { readStoredUser } from './read-stored-user';
import { seedUser } from './seed-user';

test('it opens a file that holds what a test writes to it', async () => {
  const file = openTestFile();

  onTestFinished(() => {
    file.close();
  });

  const seeded = await seedUser({ file });

  expect(readStoredUser(file, seeded.user.id)).toStrictEqual(seeded.user);
});
