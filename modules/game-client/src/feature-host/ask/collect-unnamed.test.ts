import { expect, test } from 'bun:test';
import type { Move } from '@vers/ledger-contract';
import { buildMockItem } from '../../test-utils/build-mock-item';
import { collectUnnamed } from './collect-unnamed';
import type { Unnamed } from './types';

test.each<{ title: string; move: Move; asked: Partial<Unnamed> }>([
  {
    title: 'nothing in a move of their own goods',
    move: {
      kind: 'burn',
      from: { kind: 'avatar', avatarID: 'sage' },
      goods: { items: ['sword'], counts: [] },
    },
    asked: {},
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
    asked: { itemIDs: ['axe'] },
  },
  {
    title: 'the avatar that they give to',
    move: {
      kind: 'give',
      from: { kind: 'avatar', avatarID: 'sage' },
      to: { kind: 'avatar', avatarID: 'rowan' },
      goods: { items: ['sword'], counts: [] },
    },
    asked: { avatarIDs: ['rowan'] },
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
    asked: { avatarIDs: ['rowan'] },
  },
  {
    title: 'what a craft of their own item may add',
    move: {
      kind: 'craft',
      by: 'sage',
      itemID: 'sword',
      craft: 'smith/sharpen',
      revision: 'seen',
    },
    asked: { crafts: [{ itemID: 'sword', craft: 'smith/sharpen', revision: 'seen' }] },
  },
])('it asks the game to name $title', (row) => {
  const unnamed = collectUnnamed({
    moves: [row.move],
    avatarID: 'sage',
    owned: [{ kind: 'free', item: buildMockItem() }],
  });

  expect(unnamed).toStrictEqual({ itemIDs: [], avatarIDs: [], crafts: [], ...row.asked });
});
