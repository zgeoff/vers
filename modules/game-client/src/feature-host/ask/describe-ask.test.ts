import { expect, test } from 'bun:test';
import type { Move } from '@vers/ledger-contract';
import { buildMockItem } from '../../test-utils/build-mock-item';
import { describeAsk } from './describe-ask';

test.each<{
  title: string;
  move: Move;
  leaves?: Array<string>;
  comes?: Array<string>;
  others?: Array<string>;
}>([
  {
    title: 'an item that is destroyed',
    move: {
      kind: 'burn',
      from: { kind: 'avatar', avatarID: 'sage' },
      goods: { items: ['sword'], counts: [] },
    },
    leaves: ['Rare Rusty sword'],
  },
  {
    title: 'gold that the game makes',
    move: {
      kind: 'give',
      from: { kind: 'faucet', reason: 'a reason' },
      to: { kind: 'avatar', avatarID: 'sage' },
      goods: { items: [], counts: [{ name: 'gold', amount: 1200 }] },
    },
    comes: ['1,200 gold'],
  },
  {
    title: 'a gift to another player',
    move: {
      kind: 'give',
      from: { kind: 'avatar', avatarID: 'sage' },
      to: { kind: 'avatar', avatarID: 'rowan' },
      goods: { items: ['sword'], counts: [{ name: 'gold', amount: 5 }] },
    },
    leaves: ['Rare Rusty sword', '5 gold'],
    others: ['Rowan gets Rare Rusty sword and 5 gold.'],
  },
  {
    title: 'a gift from another player',
    move: {
      kind: 'give',
      from: { kind: 'avatar', avatarID: 'rowan' },
      to: { kind: 'avatar', avatarID: 'sage' },
      goods: { items: [], counts: [{ name: 'gold', amount: 5 }] },
    },
    comes: ['5 gold'],
    others: ['Rowan gives 5 gold.'],
  },
  {
    title: "a purchase of another player's item",
    move: {
      kind: 'sell',
      holdID: 'a',
      itemID: 'axe',
      to: 'sage',
      price: { name: 'gold', amount: 5 },
    },
    leaves: ['5 gold'],
    comes: ['Rare Battle axe'],
    others: ['Rowan sells Rare Battle axe.'],
  },
  {
    title: 'a purchase of an item that the game does not know',
    move: {
      kind: 'sell',
      holdID: 'a',
      itemID: 'mace',
      to: 'sage',
      price: { name: 'gold', amount: 5 },
    },
    leaves: ['5 gold'],
    comes: ['An item with no name here (mace)'],
    others: ['Another player sells An item with no name here (mace).'],
  },
  {
    title: 'an item that is put up for sale to one player',
    move: {
      kind: 'hold',
      holdID: 'a',
      owner: { kind: 'avatar', avatarID: 'sage' },
      itemID: 'sword',
      terms: [{ kind: 'sell', to: ['rowan'], for: { name: 'gold', amount: 5 } }],
    },
    others: ['Rare Rusty sword is set aside, for sale to Rowan at 5 gold.'],
  },
  {
    title: 'an item that is put up for sale',
    move: {
      kind: 'hold',
      holdID: 'a',
      owner: { kind: 'avatar', avatarID: 'sage' },
      itemID: 'sword',
      terms: [{ kind: 'sell', to: 'anyone', for: { name: 'gold', amount: 5 } }],
    },
    others: ['Rare Rusty sword is set aside, for sale at 5 gold.'],
  },
  {
    title: 'an item of theirs that another player buys',
    move: {
      kind: 'sell',
      holdID: 'b',
      itemID: 'held-sword',
      to: 'rowan',
      price: { name: 'gold', amount: 5 },
    },
    leaves: ['Rare Rusty sword'],
    comes: ['5 gold'],
    others: ['Rowan buys Rare Rusty sword.'],
  },
  {
    title: 'an item that is no longer set aside',
    move: { kind: 'release', holdID: 'b' },
    others: ['Rare Rusty sword is free again.'],
  },
  {
    title: 'an item that a craft replaces',
    move: {
      kind: 'craft',
      by: 'sage',
      itemID: 'sword',
      craft: 'smith/sharpen',
      revision: 'seen',
    },
    others: [
      'Sharpen changes Rare Rusty sword for good. It adds one of these lines:',
      '25%: Jagged, +20% to +40% bleeding chance',
      '75%: Keen, +2 to +4 damage',
    ],
  },
  {
    title: 'a craft that can add nothing any more',
    move: {
      kind: 'craft',
      by: 'sage',
      itemID: 'sword',
      craft: 'smith/sharpen',
      revision: 'old',
    },
    others: ["Sharpen can't add anything to Rare Rusty sword now."],
  },
  {
    title: 'goods that go to an avatar that was deleted',
    move: {
      kind: 'give',
      from: { kind: 'avatar', avatarID: 'rowan' },
      to: { kind: 'avatar', avatarID: 'ash' },
      goods: { items: [], counts: [{ name: 'gold', amount: 5 }] },
    },
    others: ['Rowan gives 5 gold.', 'Another player gets 5 gold.'],
  },
  {
    title: 'a sale between two other players',
    move: {
      kind: 'sell',
      holdID: 'a',
      itemID: 'axe',
      to: 'ash',
      price: { name: 'gold', amount: 5 },
    },
    others: ['Rowan sells Rare Battle axe.', 'Another player buys Rare Battle axe.'],
  },
])('it says by name what the player agrees to for $title', (row) => {
  const described = describeAsk({
    moves: [row.move],
    avatarID: 'sage',
    feature: 'market',
    owned: [
      { kind: 'free', item: buildMockItem({ rarity: 'rare' }) },
      { kind: 'held', item: buildMockItem({ id: 'lent' }), feature: 'guild', holdID: 'b' },
      {
        kind: 'held',
        item: buildMockItem({ id: 'held-sword', rarity: 'rare' }),
        feature: 'market',
        holdID: 'b',
      },
    ],
    named: {
      items: [
        {
          item: buildMockItem({ id: 'axe', base: 'battle-axe', rarity: 'rare' }),
          ownerName: 'Rowan',
        },
      ],
      avatars: [{ avatarID: 'rowan', name: 'Rowan' }],
      crafts: [
        {
          itemID: 'sword',
          craft: 'smith/sharpen',
          revision: 'seen',
          adds: [
            {
              affix: 'jagged',
              title: 'Jagged',
              stat: 'bleeding/chance',
              least: 200_000,
              most: 400_000,
              chance: 250_000,
            },
            {
              affix: 'keen',
              title: 'Keen',
              stat: 'fight/damage',
              least: 2000,
              most: 4000,
              chance: 750_000,
            },
          ],
        },
        { itemID: 'sword', craft: 'smith/sharpen', revision: 'old', adds: [] },
      ],
    },
    words: {
      titles: [
        { kind: 'base', name: 'battle-axe', title: 'Battle axe' },
        { kind: 'rarity', name: 'rare', title: 'Rare' },
        { kind: 'base', name: 'rusty-sword', title: 'Rusty sword' },
        { kind: 'counted', name: 'gold', title: 'gold' },
        { kind: 'craft', name: 'smith/sharpen', title: 'Sharpen' },
      ],
      stats: [
        { stat: 'bleeding/chance', title: 'bleeding chance', unit: 'chance' },
        { stat: 'fight/damage', title: 'damage', unit: 'points' },
      ],
    },
  });

  expect({
    leaves: described.leaves.map((thing) => thing.name),
    comes: described.comes.map((thing) => thing.name),
    others: [...described.others],
  }).toStrictEqual({
    leaves: row.leaves ?? [],
    comes: row.comes ?? [],
    others: row.others ?? [],
  });
});
