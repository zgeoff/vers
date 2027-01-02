import { expect, test } from 'bun:test';
import type { Move } from '@vers/ledger-contract';
import { buildMockItem } from '../../test-utils/build-mock-item';
import { collectUnnamed } from './collect-unnamed';

test.each<{ title: string; move: Move; itemIDs: Array<string>; avatarIDs: Array<string> }>([
  {
    title: 'nothing in a move of their own goods',
    move: {
      kind: 'burn',
      from: { kind: 'avatar', avatarID: 'sage' },
      goods: { items: ['sword'], counts: [] },
    },
    itemIDs: [],
    avatarIDs: [],
  },
  {
    title: 'the item that they buy',
    move: {
      kind: 'sell',
      holdID: 'a',
      itemID: 'axe',
      to: 'sage',
      price: { name: 'gold', amount: 5 },
    },
    itemIDs: ['axe'],
    avatarIDs: [],
  },
  {
    title: 'the avatar that they give to',
    move: {
      kind: 'give',
      from: { kind: 'avatar', avatarID: 'sage' },
      to: { kind: 'avatar', avatarID: 'rowan' },
      goods: { items: ['sword'], counts: [] },
    },
    itemIDs: [],
    avatarIDs: ['rowan'],
  },
  {
    title: 'the one buyer of a listing',
    move: {
      kind: 'hold',
      holdID: 'a',
      owner: { kind: 'avatar', avatarID: 'sage' },
      itemID: 'sword',
      terms: [{ kind: 'sell', to: ['rowan'], for: { name: 'gold', amount: 5 } }],
    },
    itemIDs: [],
    avatarIDs: ['rowan'],
  },
])('it asks the game to name $title', (row) => {
  const unnamed = collectUnnamed({
    moves: [row.move],
    avatarID: 'sage',
    owned: [{ kind: 'free', item: buildMockItem() }],
  });

  expect(unnamed).toStrictEqual({ itemIDs: row.itemIDs, avatarIDs: row.avatarIDs });
});
