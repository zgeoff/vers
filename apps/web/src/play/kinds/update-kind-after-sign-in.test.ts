import { expect, test } from 'bun:test';
import { readPlayKind, writePlayKind } from '@vers/game-client/kinds';
import { createStubStorage } from '@vers/game-client/kinds/test-utils';
import { updateKindAfterSignIn } from './update-kind-after-sign-in';

test('it goes from offline play to the account after a sign-in, and removes the cookie', () => {
  const storage = createStubStorage();
  const page = { cookie: 'vers-scene=off; vers-new-sign-in=1' };

  writePlayKind(storage, 'offline');
  updateKindAfterSignIn(page, storage);

  expect({ kind: readPlayKind(storage), cookie: page.cookie }).toStrictEqual({
    kind: 'account',
    cookie: 'vers-new-sign-in=; Path=/play; Max-Age=0',
  });
});

test('it stays with offline play when nobody has signed in since', () => {
  const storage = createStubStorage();
  const page = { cookie: 'vers-scene=off' };

  writePlayKind(storage, 'offline');
  updateKindAfterSignIn(page, storage);

  expect({ kind: readPlayKind(storage), cookie: page.cookie }).toStrictEqual({
    kind: 'offline',
    cookie: 'vers-scene=off',
  });
});
