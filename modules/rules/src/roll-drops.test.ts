import { expect, test } from 'bun:test';
import { rollDrops } from './roll-drops';
import { buildContent } from './test-utils/chains/build-content';
import type { Drop, RollDropsInput } from './types';

function setupTest() {
  const entryID = 'a'.repeat(64);
  const mark = { name: 'wolf-hunt', grantID: 'grant' };

  const buildInput = (): RollDropsInput => {
    const content = buildContent();

    return {
      content: {
        ...content,
        counted: [
          ...content.counted,
          { name: 'wolf-head', title: 'Wolf head', most: 1, trades: false },
          { name: 'wolf-hunt', title: 'Wolf hunt', most: 1, trades: false },
        ],
        drops: content.drops.map((drop) => ({
          enemy: drop.enemy,
          gives: [
            ...drop.gives,
            {
              kind: 'count',
              name: 'wolf-head',
              needs: 'wolf-hunt',
              least: 1,
              most: 1,
              chance: 250_000,
            },
          ],
        })),
      },
      entryID,
      marks: [mark],
      drops: [{ enemy: 'wolf', count: 8 }],
      place: { avatarID: 'avatar1', nodeID: '0_0', startNumber: 0, stageNumber: 0 },
      stageKey: new Uint8Array(
        Buffer.from('971bc4cfd811f0f2ffa41c3297743cd98e5c8e9ce1fae8405bf257f298a82d43', 'hex'),
      ),
    };
  };

  const head: Drop = { kind: 'count', count: { name: 'wolf-head', amount: 1 }, needs: mark };
  const claws: Drop = { kind: 'count', count: { name: 'wolf-claw', amount: 2 }, needs: null };

  const sword: Drop = {
    kind: 'item',
    needs: null,
    item: {
      id: `${entryID}:0:rusty-sword`,
      base: 'rusty-sword',
      baseLines: [{ stat: 'fight/damage', amount: 2000 }],
      class: 'sword',
      rarity: 'common',
      slots: 2,
      affixes: [],
      madeFrom: [],
    },
  };

  const magicSword: Drop = {
    kind: 'item',
    needs: null,
    item: {
      ...sword.item,
      id: `${entryID}:7:rusty-sword`,
      rarity: 'magic',
      slots: 2,
      affixes: [
        { affix: 'keen', group: 'damage', roll: 477, line: { stat: 'fight/damage', amount: 739 } },
      ],
    },
  };

  const buildVest = (number: number): Drop => ({
    kind: 'item',
    needs: null,
    item: {
      id: `${entryID}:${number}:leather-vest`,
      base: 'leather-vest',
      baseLines: [{ stat: 'fight/life', amount: 5000 }],
      class: 'body-armour',
      rarity: 'common',
      slots: 2,
      affixes: [],
      madeFrom: [],
    },
  });

  const expected: Array<Drop> = [
    claws,
    sword,
    { ...claws, count: { name: 'wolf-claw', amount: 1 } },
    head,
    claws,
    buildVest(4),
    head,
    claws,
    buildVest(5),
    magicSword,
  ];

  return { input: buildInput(), expected, magicSword };
}

test('it rolls the worked example', () => {
  expect(rollDrops(setupTest().input)).toStrictEqual(setupTest().expected);
});

test('it drops only unmarked lines when the start has no mark', () => {
  expect(rollDrops({ ...setupTest().input, marks: [] })).toStrictEqual(
    setupTest().expected.filter((drop) => drop.kind !== 'count' || drop.needs === null),
  );
});

test('it preserves the remaining draws when a line disappears', () => {
  const input = setupTest().input;

  const content = {
    ...input.content,
    drops: input.content.drops.map((drop) => ({
      ...drop,
      gives: drop.gives.filter((line) => line.name !== 'wolf-claw'),
    })),
  };

  expect(rollDrops({ ...input, content })).toStrictEqual(
    setupTest().expected.filter((drop) => drop.kind === 'item' || drop.needs !== null),
  );
});

test('it counts seven enemies without lists before rolling wolf seven', () => {
  const input = setupTest().input;

  const content = {
    ...input.content,
    drops: input.content.drops.map((drop) => ({
      ...drop,
      gives: drop.gives.filter((line) => line.name === 'rusty-sword'),
    })),
  };

  expect(
    rollDrops({
      ...input,
      content,
      drops: [
        { enemy: 'bear', count: 7 },
        { enemy: 'wolf', count: 1 },
      ],
    }),
  ).toStrictEqual([setupTest().magicSword]);
});
