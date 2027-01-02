import { expect, onTestFinished, test } from 'bun:test';
import type { Item } from '@vers/item';
import { createLedger } from '@vers/ledger';
import { openFile } from '@vers/sqlite';
import type { Tx } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { createAvatar } from '../create-avatar';
import { deleteAvatar } from '../delete-avatar';
import { gameShape } from '../tables';
import { readNames } from './read-names';

function setupTest() {
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  invariant(opened.kind === 'opened');
  onTestFinished(opened.file.close);

  const file = opened.file;

  const ledger = createLedger(
    file,
    {
      findAccountID: () => null,
      isSigned: () => Promise.resolve(false),
      readCraftKey: () => Promise.resolve({ kind: 'unknown' }),
      createGrantID: () => 'grant',
      readInUse: () => [],
      readCounted: () => null,
      makeCrafted: () => ({ kind: 'changed' }),
    },
    { limits: {}, retired: [], clock: { now: () => 42 }, statNames: [] },
  );

  const create = (tx: Tx, accountID: string, name: string) => {
    const input = { requestID: crypto.randomUUID(), name, way: 'trade' } as const;

    const made = createAvatar(tx, { accountID, sessionID: null }, input, {
      now: () => 42,
      random: (size) => crypto.getRandomValues(new Uint8Array(size)),
      addAvatar: ledger.transaction(tx).addAvatar,
    });

    invariant(made.kind === 'created');

    return made.avatar.avatarID;
  };

  const sword: Item = {
    id: 'sword-1',
    base: 'rusty-sword',
    baseLines: [],
    class: 'sword',
    rarity: 'rare',
    slots: 0,
    affixes: [],
    madeFrom: [],
  };

  const mintSword = (tx: Tx, to: string) =>
    ledger.transaction(tx).submit({
      key: 'fight-1',
      moves: [{ kind: 'mint', to, items: [sword], counts: [] }],
    });

  const read = (tx: Tx, itemIDs: ReadonlyArray<string>, avatarIDs: ReadonlyArray<string>) =>
    readNames(tx, { itemIDs, avatarIDs }, ledger.transaction(tx).readOwnedItems);

  return { file, ledger, sword, create, mintSword, read };
}

test("it names another account's item, its owner and an avatar", () => {
  const ctx = setupTest();

  const found = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'ada', 'Karnak');

    ctx.mintSword(tx, avatarID);

    return { avatarID, names: ctx.read(tx, ['sword-1'], [avatarID]) };
  });

  expect(found.names).toStrictEqual({
    items: [{ item: ctx.sword, ownerName: 'Karnak' }],
    avatars: [{ avatarID: found.avatarID, name: 'Karnak' }],
  });
});

test('it leaves out an item and an avatar that the game does not know', () => {
  const ctx = setupTest();
  const names = ctx.file.run((tx) => ctx.read(tx, ['no-item'], ['nobody']));

  expect(names).toStrictEqual({ items: [], avatars: [] });
});

test('it gives no name for an avatar that was deleted', () => {
  const ctx = setupTest();

  const names = ctx.file.run((tx) => {
    const avatarID = ctx.create(tx, 'ada', 'Karnak');

    ctx.mintSword(tx, avatarID);

    deleteAvatar(
      tx,
      { accountID: 'ada', sessionID: null },
      { avatarID, name: 'Karnak' },
      { now: () => 43, observed: 0, endAvatar: ctx.ledger.transaction(tx).endAvatar },
    );

    return ctx.read(tx, ['sword-1'], [avatarID]);
  });

  expect(names).toStrictEqual({ items: [{ item: ctx.sword, ownerName: null }], avatars: [] });
});
