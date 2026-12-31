import { expect, onTestFinished, test } from 'bun:test';
import { openFile } from '@vers/sqlite';
import type { Tx } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { createAvatar, listAvatars } from './create-avatar';
import { deleteAvatar } from './delete-avatar';
import { renameAvatar } from './rename-avatar';
import { gameShape } from './tables';

function setupTest() {
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  invariant(opened.kind === 'opened');
  onTestFinished(opened.file.close);

  const player = { accountID: 'ada', sessionID: null };

  const create = (tx: Tx, name: string, accountID = player.accountID) => {
    const input = { requestID: crypto.randomUUID(), name, way: 'trade' } as const;

    const made = createAvatar(tx, { ...player, accountID }, input, {
      now: () => 42,
      random: (size) => crypto.getRandomValues(new Uint8Array(size)),
      addAvatar: () => {},
    });

    invariant(made.kind === 'created');

    return made.avatar.avatarID;
  };

  return {
    file: opened.file,
    player,
    create,
    readNames: (tx: Tx) => listAvatars(tx, player).map((avatar) => avatar.name),
  };
}

test('it gives an avatar its new name', () => {
  const ctx = setupTest();

  const found = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'Karnak');
    const answer = renameAvatar(tx, ctx.player, { avatarID, name: 'Mirelle' });

    return { answer, names: ctx.readNames(tx) };
  });

  expect(found).toStrictEqual({ answer: { kind: 'renamed' }, names: ['Mirelle'] });
});

test('it changes only the case of a name that the avatar has already', () => {
  const ctx = setupTest();

  const found = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'Karnak');
    const answer = renameAvatar(tx, ctx.player, { avatarID, name: 'karNAK' });

    return { answer, names: ctx.readNames(tx) };
  });

  expect(found).toStrictEqual({ answer: { kind: 'renamed' }, names: ['karNAK'] });
});

test("it refuses the name of another player's avatar in any case, and keeps the old one", () => {
  const ctx = setupTest();

  const found = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'Karnak');

    ctx.create(tx, 'Mirelle', 'bea');

    const answer = renameAvatar(tx, ctx.player, { avatarID, name: 'mirelle' });

    return { answer, names: ctx.readNames(tx) };
  });

  expect(found).toStrictEqual({ answer: { kind: 'name-taken' }, names: ['Karnak'] });
});

test('it takes the name of a deleted avatar', () => {
  const ctx = setupTest();

  const found = ctx.file.run((tx) => {
    const deletedID = ctx.create(tx, 'Mirelle');
    const avatarID = ctx.create(tx, 'Karnak');

    deleteAvatar(
      tx,
      ctx.player,
      { avatarID: deletedID, name: 'Mirelle' },
      { observed: 0, now: () => 42, endAvatar: () => {} },
    );

    const answer = renameAvatar(tx, ctx.player, { avatarID, name: 'Mirelle' });

    return { answer, names: ctx.readNames(tx) };
  });

  expect(found).toStrictEqual({ answer: { kind: 'renamed' }, names: ['Mirelle'] });
});

test("it refuses another account's avatar", () => {
  const ctx = setupTest();

  const rename = () =>
    ctx.file.run((tx) => {
      const avatarID = ctx.create(tx, 'Karnak', 'bea');

      return renameAvatar(tx, ctx.player, { avatarID, name: 'Mirelle' });
    });

  expect(rename).toThrow('NOT_FOUND');
});

test('it refuses a deleted avatar', () => {
  const ctx = setupTest();

  const rename = () =>
    ctx.file.run((tx) => {
      const input = { avatarID: ctx.create(tx, 'Karnak'), name: 'Karnak' };

      deleteAvatar(tx, ctx.player, input, { observed: 0, now: () => 42, endAvatar: () => {} });

      return renameAvatar(tx, ctx.player, { ...input, name: 'Mirelle' });
    });

  expect(rename).toThrow('NOT_FOUND');
});
