import { expect, onTestFinished, test } from 'bun:test';
import { openFile } from '@vers/sqlite';
import type { Tx } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { createAvatar, listAvatars, readDeliveryAvatar } from '../create-avatar';
import { gameShape } from '../tables';
import { resetAccount } from './reset-account';

interface NewAvatar {
  readonly name: string;
  readonly way: 'self-found' | 'trade';
}

function setupTest() {
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  invariant(opened.kind === 'opened');
  onTestFinished(opened.file.close);

  const added: Array<unknown> = [];
  const ended: Array<string> = [];

  const ports = {
    now: () => 42,
    random: (size: number) => crypto.getRandomValues(new Uint8Array(size)),
    addAvatar: (avatarID: string, economy: string) => {
      added.push([avatarID, economy]);
    },
    endAvatar: (avatarID: string) => {
      ended.push(avatarID);
    },
  };

  const create = (tx: Tx, accountID: string, avatar: NewAvatar) => {
    const input = { requestID: crypto.randomUUID(), ...avatar };
    const made = createAvatar(tx, { accountID, sessionID: null }, input, ports);

    invariant(made.kind === 'created');

    return made.avatar.avatarID;
  };

  return { file: opened.file, ports, added, ended, create };
}

test('it puts a new avatar of the same name and way in the place of each old one', () => {
  const ctx = setupTest();
  const player = { accountID: 'ada', sessionID: null };

  const found = ctx.file.run((tx) => {
    const oldID = ctx.create(tx, 'ada', { name: 'Heron', way: 'self-found' });
    const answer = resetAccount(tx, { accountID: 'ada', keepsAvatars: true }, ctx.ports);

    return {
      oldID,
      answer,
      listed: listAvatars(tx, player),
      deletedAtMs: readDeliveryAvatar(tx, player, oldID).deleted_at_ms,
    };
  });

  const newID = found.listed[0]?.avatarID;

  expect(found).toStrictEqual({
    oldID: expect.any(String),
    answer: { avatars: 1 },
    listed: [
      {
        avatarID: expect.any(String),
        name: 'Heron',
        way: 'self-found',
        xp: 0,
        level: 1,
        createdAtMs: 42,
      },
    ],
    deletedAtMs: 42,
  });

  expect(newID).not.toBe(found.oldID);
  expect(ctx.ended).toStrictEqual([found.oldID]);

  expect(ctx.added).toStrictEqual([
    [found.oldID, `own:${found.oldID}`],
    [newID, `own:${newID}`],
  ]);
});

test('it leaves no avatar when the account goes too, and frees their names', () => {
  const ctx = setupTest();

  const found = ctx.file.run((tx) => {
    ctx.create(tx, 'ada', { name: 'Heron', way: 'trade' });
    ctx.create(tx, 'ada', { name: 'Egret', way: 'trade' });

    const answer = resetAccount(tx, { accountID: 'ada', keepsAvatars: false }, ctx.ports);
    const listed = listAvatars(tx, { accountID: 'ada', sessionID: null });

    ctx.create(tx, 'grace', { name: 'Heron', way: 'trade' });

    return { answer, listed };
  });

  expect(found).toStrictEqual({ answer: { avatars: 2 }, listed: [] });
});

test("it leaves another account's avatars alone", () => {
  const ctx = setupTest();

  const found = ctx.file.run((tx) => {
    const otherID = ctx.create(tx, 'grace', { name: 'Egret', way: 'trade' });
    const answer = resetAccount(tx, { accountID: 'ada', keepsAvatars: false }, ctx.ports);
    const listed = listAvatars(tx, { accountID: 'grace', sessionID: null });

    return { otherID, answer, listed: listed.map((avatar) => avatar.avatarID) };
  });

  expect(found).toStrictEqual({
    otherID: expect.any(String),
    answer: { avatars: 0 },
    listed: [found.otherID],
  });
});
