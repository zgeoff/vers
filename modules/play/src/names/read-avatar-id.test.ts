import { expect, onTestFinished, test } from 'bun:test';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { createAvatar } from '../create-avatar';
import { deleteAvatar } from '../delete-avatar';
import { renameAvatar } from '../rename-avatar';
import { gameShape } from '../tables';
import { readAvatarID } from './read-avatar-id';

function setupTest() {
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  invariant(opened.kind === 'opened');
  onTestFinished(opened.file.close);

  const file = opened.file;
  const player = { accountID: 'ada', sessionID: null };

  return {
    file,
    player,
    create: (name: string) => {
      const input = { requestID: crypto.randomUUID(), name, way: 'trade' } as const;

      const made = file.run((tx) =>
        createAvatar(tx, player, input, {
          now: () => 42,
          random: (size) => crypto.getRandomValues(new Uint8Array(size)),
          addAvatar: () => {},
        }),
      );

      invariant(made.kind === 'created');

      return made.avatar.avatarID;
    },
  };
}

test.each(['Karnak', 'karnak'])('it finds the avatar Karnak by the name %s', (name) => {
  const ctx = setupTest();
  const avatarID = ctx.create('Karnak');

  ctx.create('Mirelle');

  expect(readAvatarID(ctx.file.read, name)).toStrictEqual({ kind: 'found', avatarID });
});

test('it finds nobody by a name with the Kelvin sign, which only looks like a K', () => {
  const ctx = setupTest();

  ctx.create('Karnak');

  expect(readAvatarID(ctx.file.read, '\u212Aarnak')).toStrictEqual({ kind: 'not-found' });
});

test('it finds nobody by a name that an avatar gave up', () => {
  const ctx = setupTest();
  const avatarID = ctx.create('Karnak');

  ctx.file.run((tx) => renameAvatar(tx, ctx.player, { avatarID, name: 'Mirelle' }));

  expect(readAvatarID(ctx.file.read, 'Karnak')).toStrictEqual({ kind: 'not-found' });
});

test('it finds the avatar that took the name of a deleted one', () => {
  const ctx = setupTest();
  const deletedID = ctx.create('Karnak');

  ctx.file.run((tx) =>
    deleteAvatar(
      tx,
      ctx.player,
      { avatarID: deletedID, name: 'Karnak' },
      { now: () => 43, observed: 0, endAvatar: () => {} },
    ),
  );

  const avatarID = ctx.create('Karnak');

  expect(readAvatarID(ctx.file.read, 'Karnak')).toStrictEqual({ kind: 'found', avatarID });
});
