import { expect, test } from 'bun:test';
import { createTempDir } from '@zgeoff/testing/fs';
import { createFolderSession } from './create-folder-session';

function setupTest() {
  const folder = createTempDir('vers-session').path;

  return { start: () => createFolderSession(folder) };
}

test('it knows nobody at the first start', async () => {
  const ctx = setupTest();
  const session = ctx.start();

  const own = await session.readSession();

  expect([session.read(), own]).toStrictEqual([null, null]);
});

test('it keeps whoever signed in, as the same device, at the next start', async () => {
  const ctx = setupTest();
  const session = ctx.start();

  session.write('ada');

  const before = await session.readSession();
  const after = await ctx.start().readSession();

  expect(after).toStrictEqual({
    accountID: 'ada',
    deviceID: before?.deviceID ?? '',
    isCurrent: expect.any(Function),
  });
});

test('it stays one device through a sign-out and another sign-in', async () => {
  const ctx = setupTest();
  const session = ctx.start();

  session.write('ada');

  const first = await session.readSession();

  session.write(null);
  session.write('grace');

  const second = await session.readSession();

  expect(second).toMatchObject({ accountID: 'grace', deviceID: first?.deviceID });
});

test('it ends the last session once the same player signs in again', async () => {
  const ctx = setupTest();
  const session = ctx.start();

  session.write('ada');

  const first = await session.readSession();

  const wasCurrent = first?.isCurrent();

  session.write('ada');

  expect([wasCurrent, first?.isCurrent()]).toStrictEqual([true, false]);
});

test('it asks for the avatars of a sign-in until the device has taken them', () => {
  const ctx = setupTest();

  ctx.start().write('ada');

  const unfinished = ctx.start();
  const wasNew = unfinished.read()?.isNew;

  unfinished.markTaken();

  expect([wasNew, ctx.start().read()?.isNew]).toStrictEqual([true, false]);
});
