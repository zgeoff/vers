import { expect, test } from 'bun:test';
import type { ContentDocument } from '@vers/rules';
import { buildContent } from '@vers/rules/fixtures';
import { mergeContent } from './merge-content';

type Affix = ContentDocument['items']['affixes'][number];

function setupTest() {
  const content = buildContent();

  return {
    content,
    buildAffix: (name: string, stat: Affix['line']['stat'], least: number, weight = 1): Affix => ({
      name,
      title: name,
      group: name,
      weight,
      fits: ['sword'],
      line: { stat, least, most: 400_000 },
    }),
    withAffixes: (affixes: ReadonlyArray<Affix>): ContentDocument => ({
      ...content,
      items: { ...content.items, affixes },
    }),
    withTuning: (
      tuning: Partial<ContentDocument['encounter']['tuning']>,
      contentVersion = '1',
    ): ContentDocument => ({
      ...content,
      contentVersion,
      encounter: { ...content.encounter, tuning: { ...content.encounter.tuning, ...tuning } },
    }),
  };
}

test('it keeps the live content when no release carried content before', () => {
  const ctx = setupTest();
  const live = ctx.withTuning({ growthPercent: 70 }, '6');

  expect(mergeContent({ base: null, live, released: ctx.content })).toStrictEqual(live);
});

test.each([
  { name: 'takes a number that only the repo changed', live: 50, released: 60, merged: 60 },
  { name: 'keeps a number that only the live game changed', live: 70, released: 50, merged: 70 },
  { name: 'keeps the live number when both changed it', live: 70, released: 60, merged: 70 },
])('it $name', (row) => {
  const ctx = setupTest();

  const merged = mergeContent({
    base: ctx.withTuning({ growthPercent: 50 }),
    live: ctx.withTuning({ growthPercent: row.live }, '6'),
    released: ctx.withTuning({ growthPercent: row.released }),
  });

  expect(merged).toStrictEqual(ctx.withTuning({ growthPercent: row.merged }, '6'));
});

test("it swaps one effect's affix for another's, and keeps the tuned numbers of the rest", () => {
  const ctx = setupTest();
  const jagged = ctx.buildAffix('jagged', 'bleeding/chance', 200_000);
  const keen = ctx.buildAffix('keen', 'fight/damage', 2000);
  const sturdy = ctx.buildAffix('sturdy', 'fight/life', 1000);
  const tunedKeen = ctx.buildAffix('keen', 'fight/damage', 5000, 3);

  const merged = mergeContent({
    base: ctx.withAffixes([jagged, keen]),
    live: ctx.withAffixes([ctx.buildAffix('jagged', 'bleeding/chance', 1), tunedKeen]),
    released: ctx.withAffixes([sturdy, keen]),
  });

  expect(merged).toStrictEqual(ctx.withAffixes([sturdy, tunedKeen]));
});

test('it takes the whole line of an affix that the repo moved to another stat', () => {
  const ctx = setupTest();
  const moved = ctx.buildAffix('jagged', 'fight/damage', 3000);

  const merged = mergeContent({
    base: ctx.withAffixes([ctx.buildAffix('jagged', 'bleeding/chance', 200_000)]),
    live: ctx.withAffixes([ctx.buildAffix('jagged', 'bleeding/chance', 250_000, 4)]),
    released: ctx.withAffixes([moved]),
  });

  expect(merged).toStrictEqual(ctx.withAffixes([{ ...moved, weight: 4 }]));
});

test('it keeps what was published on the live game, and out what was taken out there', () => {
  const ctx = setupTest();
  const jagged = ctx.buildAffix('jagged', 'bleeding/chance', 200_000);
  const keen = ctx.buildAffix('keen', 'fight/damage', 2000);
  const sturdy = ctx.buildAffix('sturdy', 'fight/life', 1000);
  const swift = ctx.buildAffix('swift', 'fight/life', 500);

  const merged = mergeContent({
    base: ctx.withAffixes([jagged, keen]),
    live: ctx.withAffixes([keen, sturdy]),
    released: ctx.withAffixes([ctx.buildAffix('jagged', 'bleeding/chance', 1), keen, swift]),
  });

  expect(merged).toStrictEqual(ctx.withAffixes([keen, sturdy, swift]));
});

test('it adds a line of the repo to a list where the live game has two for one stat', () => {
  const ctx = setupTest();
  const life = { stat: 'fight/life', amount: 200_000, perLevel: 0 } as const;
  const extraLife = { ...life, amount: 10 };
  const damage = { ...life, stat: 'fight/damage' } as const;

  const merged = mergeContent({
    base: { ...ctx.content, avatar: { lines: [life] } },
    live: { ...ctx.content, avatar: { lines: [life, extraLife] } },
    released: { ...ctx.content, avatar: { lines: [life, damage] } },
  });

  expect(merged).toStrictEqual({
    ...ctx.content,
    avatar: { lines: [life, extraLife, damage] },
  });
});

test('it takes the order that the repo gives a list', () => {
  const ctx = setupTest();
  const keen = ctx.buildAffix('keen', 'fight/damage', 2000);
  const sturdy = ctx.buildAffix('sturdy', 'fight/life', 1000);
  const tuned = ctx.buildAffix('keen', 'fight/damage', 9000);

  const merged = mergeContent({
    base: ctx.withAffixes([keen, sturdy]),
    live: ctx.withAffixes([tuned, sturdy]),
    released: ctx.withAffixes([sturdy, keen]),
  });

  expect(merged).toStrictEqual(ctx.withAffixes([sturdy, tuned]));
});

test('it keeps the order that the live game gives a list', () => {
  const ctx = setupTest();
  const keen = ctx.buildAffix('keen', 'fight/damage', 2000);
  const sturdy = ctx.buildAffix('sturdy', 'fight/life', 1000);
  const swift = ctx.buildAffix('swift', 'fight/life', 500);

  const merged = mergeContent({
    base: ctx.withAffixes([keen, sturdy]),
    live: ctx.withAffixes([sturdy, keen]),
    released: ctx.withAffixes([keen, swift, sturdy]),
  });

  expect(merged).toStrictEqual(ctx.withAffixes([sturdy, keen, swift]));
});
