import { expect, onTestFinished, test } from 'bun:test';
import { openFile } from '@vers/sqlite';
import type { Tx } from '@vers/sqlite';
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

  const player = { accountID: 'ada', sessionID: null };

  const create = (tx: Tx, name: string) => {
    const input = { requestID: crypto.randomUUID(), name, way: 'trade' } as const;

    const made = createAvatar(tx, player, input, {
      now: () => 42,
      random: (size) => crypto.getRandomValues(new Uint8Array(size)),
      addAvatar: () => {},
    });

    invariant(made.kind === 'created');

    return made.avatar.avatarID;
  };

  return { file: opened.file, player, create };
}

test.each(['Karnak', 'karnak'])('it finds the avatar Karnak by the name %s', (name) => {
  const ctx = setupTest();

  const result = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'Karnak');

    ctx.create(tx, 'Mirelle');

    return { avatarID, answer: readAvatarID(tx, name) };
  });

  expect(result.answer).toStrictEqual({ kind: 'found', avatarID: result.avatarID });
});

test('it finds nobody by a name that an avatar gave up', () => {
  const ctx = setupTest();

  const answer = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'Karnak');

    renameAvatar(tx, ctx.player, { avatarID, name: 'Mirelle' });

    return readAvatarID(tx, 'Karnak');
  });

  expect(answer).toStrictEqual({ kind: 'not-found' });
});

test('it finds the avatar that took the name of a deleted one', () => {
  const ctx = setupTest();

  const result = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'Karnak');

    deleteAvatar(
      tx,
      ctx.player,
      { avatarID, name: 'Karnak' },
      { now: () => 43, observed: 0, endAvatar: () => {} },
    );

    const before = readAvatarID(tx, 'Karnak');
    const nextID = ctx.create(tx, 'Karnak');

    return { before, nextID, after: readAvatarID(tx, 'Karnak') };
  });

  expect([result.before, result.after]).toStrictEqual([
    { kind: 'not-found' },
    { kind: 'found', avatarID: result.nextID },
  ]);
});
