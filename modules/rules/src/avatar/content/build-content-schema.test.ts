import { expect, test } from 'bun:test';
import { buildContent } from '../test-utils/build-content';
import { withWaves } from '../test-utils/with-waves';
import { buildContentSchema } from './build-content-schema';

test('it accepts the versioned encounter and item tables', () => {
  const content = buildContent();

  expect(content).toStrictEqual(buildContentSchema([], []).parse(content));
});

function setupTest() {
  const content = buildContent();
  const activities = content.activities;
  const items = content.items;
  const gear = content.gear;
  const counted = content.counted;
  const drops = content.drops;
  const encounter = content.encounter;
  const drop = { kind: 'count', name: 'wolf-claw', needs: null, least: 1, most: 2, chance: 1 };

  return [
    { activities: [...activities, ...activities] },
    { activities: [{ ...activities[0], title: '' }] },
    { activities: [{ ...activities[0], maximumMs: 7_200_001 }] },
    { activities: [{ ...activities[0], stages: [{ kind: 'other' }] }] },
    { activities: [{ ...activities[0], stages: [] }] },

    // a later stage is held to the same size as the first
    {
      activities: activities.map((activity) => ({
        ...activity,
        stages: [
          ...activity.stages,
          { ...activity.stages[0], waveSizeMin: 1000, waveSizeMax: 1000 },
        ],
      })),
    },
    ...[
      { everyMs: 0, lastsMs: 1000 },
      { everyMs: 1000, lastsMs: 1_800_001 },
      { everyMs: 1000, lastsMs: 1_000_000 },
      { everyMs: 1000, lastsMs: 300_000 },

      // the wolves alone fit in an entry, but not beside the rest of what it holds
      { everyMs: 1000, lastsMs: 190_000 },
    ].map((policy) => ({
      activities: [{ ...activities[0], stages: [{ kind: 'arrivals', ...policy }] }],
    })),
    { encounter: { ...encounter, pools: [] } },
    {
      encounter: {
        ...encounter,
        archetypes: encounter.archetypes.map((enemy) => ({ ...enemy, baseXP: 45_035_996_273_704 })),
      },
    },
    { activities: withWaves(content, { waveCountMax: 1000 }).activities },
    { activities: withWaves(content, { waveCountMin: 3 }).activities },
    { activities: withWaves(content, { waveSizeMin: 2 }).activities },
    { items: { ...items, bases: [...items.bases, ...items.bases] } },
    { items: { ...items, bases: [{ ...items.bases[0], slots: 11 }, items.bases[1]] } },
    { items: { ...items, affixes: [{ ...items.affixes[0], fits: ['missing'] }] } },
    {
      items: {
        ...items,
        affixes: [{ ...items.affixes[0], line: { stat: 'missing', least: 1, most: 2 } }],
      },
    },
    {
      items: {
        ...items,
        affixes: [
          { ...items.affixes[0], line: { stat: 'fight/life', least: -1, most: 1_000_000_000_000 } },
        ],
      },
    },
    { items: { ...items, affixes: [{ ...items.affixes[0], weight: 0 }] } },
    { items: { ...items, affixes: [{ ...items.affixes[0], weight: 1.5 }] } },
    {
      items: {
        ...items,
        affixes: [
          { ...items.affixes[0], weight: 2 ** 32 },
          { ...items.affixes[0], name: 'keen' },
        ],
      },
    },
    { items: { ...items, rarities: [] } },
    { items: { ...items, rarities: [...items.rarities, ...items.rarities] } },
    { items: { ...items, rarities: [{ ...items.rarities[0], weight: 0 }] } },
    { items: { ...items, rarities: [{ ...items.rarities[0], weight: 0.5 }] } },
    { items: { ...items, rarities: [{ ...items.rarities[0], least: 2, most: 1 }] } },
    { gear: { ...gear, slots: gear.slots.slice(1) } },
    { gear: { ...gear, slots: [...gear.slots, ...gear.slots.slice(1)] } },
    ...[
      { id: '2nd-ring' },
      { id: '__proto__' },
      { title: '' },
      { takes: [] },
      { takes: ['ring', 'ring'] },
      { emptyLines: [{ stat: 'missing', amount: 1 }] },
      { class: 'ring' },
    ].map((change) => ({
      gear: {
        ...gear,
        slots: [
          ...gear.slots,
          { id: 'ring', title: 'Ring', takes: ['ring'], emptyLines: [], ...change },
        ],
      },
    })),
    {
      gear: {
        ...gear,
        slots: [
          ...gear.slots,
          ...Array.from({ length: 9 }, (_, index) => ({
            id: `ring-${index}`,
            title: 'Ring',
            takes: ['ring'],
            emptyLines: [],
          })),
        ],
      },
    },
    { stats: [] },
    { stats: content.stats.filter((stat) => stat.name !== 'fight/life') },
    { stats: [...content.stats, ...content.stats] },
    { stats: [...content.stats, { name: 'missing', title: 'missing', unit: 'points' }] },
    { stats: [...content.stats.slice(1), { ...content.stats[0], unit: 'shares' }] },
    { gear: { ...gear, skills: [] } },
    { gear: { ...gear, skills: [...gear.skills, ...gear.skills] } },
    { gear: { ...gear, skills: [{ ...gear.skills[0], attackMs: 0 }] } },
    { gear: { ...gear, skills: [{ ...gear.skills[0], leastMilli: 2, mostMilli: 1 }] } },
    {
      encounter: {
        ...encounter,
        archetypes: encounter.archetypes.map((enemy) => ({
          ...enemy,
          skills: [{ id: 'weapon', leastMilli: 2, mostMilli: 1, attackMs: 1000 }],
        })),
      },
    },
    { encounter: { ...encounter, tuning: { ...encounter.tuning, growthPercent: -1 } } },
    { avatar: { lines: [{ stat: 'missing', amount: 1, perLevel: 0 }] } },

    // the lines fit at level 1, and not at the highest level
    { avatar: { lines: [{ stat: 'fight/life', amount: 1, perLevel: 1_000_000_000 }] } },
    {
      avatar: {
        lines: Array.from({ length: 11 }, () => ({ stat: 'fight/life', amount: 1, perLevel: 0 })),
      },
    },
    { counted: [...counted, ...counted] },
    { counted: [...counted, { ...counted[0], name: 'rusty-sword' }] },
    { drops: [...drops, ...drops] },
    { drops: [{ enemy: 'wolf', gives: [drop, drop] }] },
    { drops: [{ enemy: 'missing', gives: [] }] },
    { drops: [{ enemy: 'wolf', gives: [{ ...drop, needs: 'missing' }] }] },
    { drops: [{ enemy: 'wolf', gives: [{ ...drop, needs: 'wolf-claw' }] }] },
    { drops: [{ enemy: 'wolf', gives: [{ ...drop, most: 1_000_001 }] }] },
    { drops: [{ enemy: 'wolf', gives: [{ ...drop, least: 3 }] }] },
    { drops: [{ enemy: 'wolf', gives: [{ ...drop, chance: 0 }] }] },
  ];
}

test.each(setupTest())('it refuses invalid content %j', (change) => {
  expect(buildContentSchema([], []).safeParse({ ...buildContent(), ...change }).success).toBe(
    false,
  );
});

test.each([
  [[{ id: 'flame', title: 'Flame', kind: 'debuff' }], true],
  [[], false],
  [[{ id: 'flame', title: '', kind: 'debuff' }], false],
  [[{ id: 'flame', title: 'Flame', kind: 'other' }], false],
  [
    [
      { id: 'flame', title: 'Flame', kind: 'debuff' },
      { id: 'flame', title: 'Fire', kind: 'buff' },
    ],
    false,
  ],
  [
    [
      { id: 'flame', title: 'Flame', kind: 'debuff' },
      { id: 'missing', title: 'Missing', kind: 'buff' },
    ],
    false,
  ],
])('it checks the titles of the effects %j', (effects, expected) => {
  const content = buildContent();
  const stats = [...content.stats, { name: 'flame/power', title: 'flame', unit: 'points' }];
  const schema = buildContentSchema(['flame/power'], []);

  expect(schema.safeParse({ ...content, stats, effects }).success).toBe(expected);
});

test('it keeps the slot of a class whose last base is gone', () => {
  const content = buildContent();
  const slots = content.gear.slots.map((slot) => ({ ...slot, takes: [...slot.takes, 'axe'] }));
  const changed = { ...content, gear: { ...content.gear, slots } };

  expect(buildContentSchema([], []).safeParse(changed).success).toBe(true);
});

test('it accepts a third slot, and two slots that take one class', () => {
  const content = buildContent();
  const ring = { takes: ['ring'], emptyLines: [] };

  const slots = [
    ...content.gear.slots,
    { id: 'helmet', title: 'Helmet', takes: ['helmet'], emptyLines: [] },
    { ...ring, id: 'ring-1', title: 'Left ring' },
    { ...ring, id: 'ring-2', title: 'Right ring' },
  ];

  const changed = { ...content, gear: { ...content.gear, slots } };

  expect(buildContentSchema([], []).safeParse(changed).data?.gear.slots).toMatchObject(slots);
});

test('it rejects an item behind a mark even when the mark does not trade', () => {
  const content = buildContent();
  const counted = [...content.counted, { name: 'hunt', title: 'Hunt', most: 1, trades: false }];

  const drops = [
    { enemy: 'wolf', gives: [{ name: 'rusty-sword', kind: 'item', chance: 1, needs: 'hunt' }] },
  ];

  expect(buildContentSchema([], []).safeParse({ ...content, counted, drops }).success).toBe(false);
});

test('it refuses a craft whose feature is absent', () => {
  const content = buildContent();

  const craft = {
    name: 'smith/sharpen',
    title: 'Sharpen',
    fits: ['sword'],
    price: [{ name: 'wolf-claw', amount: 5 }],
    change: { kind: 'add', affixes: ['sturdy'] },
  };

  const items = { ...content.items, crafts: [craft] };

  expect(buildContentSchema([], []).safeParse({ ...content, items }).success).toBe(false);
});

test.each([
  { title: 'nothing', price: [] },
  { title: 'a counted thing that the content lacks', price: [{ name: 'silver', amount: 1 }] },
  { title: 'more than an avatar can hold', price: [{ name: 'wolf-claw', amount: 1_000_001 }] },
  { title: 'less than one', price: [{ name: 'wolf-claw', amount: 0 }] },
  {
    title: 'one thing twice',
    price: [
      { name: 'wolf-claw', amount: 1 },
      { name: 'wolf-claw', amount: 2 },
    ],
  },
])('it refuses a craft that costs $title', (row) => {
  const content = buildContent();

  const craft = {
    name: 'smith/sharpen',
    title: 'Sharpen',
    fits: ['sword'],
    price: row.price,
    change: { kind: 'add', affixes: ['sturdy'] },
  };

  const items = { ...content.items, crafts: [craft] };

  expect(buildContentSchema([], ['smith']).safeParse({ ...content, items }).success).toBe(false);
});

test('it keeps the affixes and crafts of a class whose last base is retired', () => {
  const content = buildContent();

  const craft = {
    name: 'smith/sharpen',
    title: 'Sharpen',
    fits: ['sword'],
    price: [{ name: 'wolf-claw', amount: 5 }],
    change: { kind: 'add', affixes: ['sturdy'] },
  };

  const bases = content.items.bases.filter((base) => base.class !== 'sword');
  const items = { ...content.items, bases, crafts: [craft] };

  expect(buildContentSchema([], ['smith']).safeParse({ ...content, items }).success).toBe(true);
});

test('it refuses a title that canonical JSON cannot hold', () => {
  const content = buildContent();
  const bases = content.items.bases.map((base) => ({ ...base, title: 'Sword \uD800' }));
  const items = { ...content.items, bases };

  expect(buildContentSchema([], []).safeParse({ ...content, items }).success).toBe(false);
});

test('it refuses more lines on a base than an opening entry has room for', () => {
  const content = buildContent();
  const lines = Array.from({ length: 11 }, () => ({ stat: 'fight/damage', amount: 1 }));
  const bases = content.items.bases.map((base) => ({ ...base, lines }));
  const items = { ...content.items, bases };

  expect(buildContentSchema([], []).safeParse({ ...content, items }).success).toBe(false);
});

test('it rejects more than twenty different marks', () => {
  const content = buildContent();

  const marks = Array.from({ length: 21 }, (_, index) => ({
    name: `hunt-${index}`,
    title: 'Hunt',
    most: 1,
    trades: false,
  }));

  const heads = marks.map((mark) => ({ ...mark, name: `head-${mark.name}` }));

  const gives = marks.map((mark) => ({
    kind: 'count',
    name: `head-${mark.name}`,
    needs: mark.name,
    least: 1,
    most: 1,
    chance: 1,
  }));

  expect(
    buildContentSchema([], []).safeParse({
      ...content,
      counted: [...heads, ...marks],
      drops: [{ enemy: 'wolf', gives }],
    }).success,
  ).toBe(false);
});

test('it refuses an impossible wave or a stat total the fight cannot use', () => {
  const content = buildContent();
  const encounter = content.encounter;

  const huge = {
    ...withWaves(content, { waveSizeMin: 2 ** 31, waveSizeMax: 2 ** 31 }),
    encounter: {
      ...encounter,
      archetypes: encounter.archetypes.map((enemy) => ({ ...enemy, baseXP: 0 })),
    },
  };

  const extra = {
    ...content,
    encounter: {
      ...encounter,
      archetypes: [
        { ...encounter.archetypes[0], lines: [{ stat: 'fight/life', amount: 1_000_000_000_000 }] },
      ],
    },
  };

  expect(
    [huge, extra].map((value) => buildContentSchema([], []).safeParse(value).success),
  ).toStrictEqual([false, false]);
});

test('it preserves trade and mark rules and counts from registered faucets', () => {
  const content = buildContent();

  const changed = {
    ...content,
    counted: content.counted.map((thing) => ({ ...thing, trades: false })),
  };

  const marked = {
    ...changed,
    counted: [...changed.counted, { name: 'hunt', title: 'Hunt', trades: false, most: 1 }],
    drops: [
      {
        enemy: 'wolf',
        gives: [{ name: 'wolf-claw', kind: 'count', needs: 'hunt', least: 1, most: 1, chance: 1 }],
      },
    ],
  };

  expect(
    buildContentSchema([], [], { previous: [content], active: [], faucets: [] }).safeParse(changed)
      .success,
  ).toBe(false);

  expect(
    buildContentSchema([], [], { previous: [changed], active: [], faucets: [] }).safeParse(marked)
      .success,
  ).toBe(false);

  expect(
    buildContentSchema([], [], { previous: [], active: [], faucets: ['missing'] }).safeParse(
      content,
    ).success,
  ).toBe(false);

  expect(
    buildContentSchema([], [], { previous: [], active: [], faucets: ['wolf-claw'] }).safeParse(
      content,
    ).success,
  ).toBe(true);
});

test('it counts marks across all versions still taking play', () => {
  const content = buildContent();

  const buildHunts = (prefix: string) => {
    const hunts = Array.from({ length: 11 }, (_, index) => ({
      name: prefix + String(index),
      title: 'Hunt',
      most: 1,
      trades: false,
    }));

    const heads = hunts.map((thing) => ({ ...thing, name: `${thing.name}-head` }));

    const gives = hunts.map((thing) => ({
      kind: 'count' as const,
      name: `${thing.name}-head`,
      needs: thing.name,
      chance: 1,
      least: 1,
      most: 1,
    }));

    return { ...content, counted: [...hunts, ...heads], drops: [{ enemy: 'wolf', gives }] };
  };

  const previous = buildHunts('past');
  const next = buildHunts('next');

  expect(
    buildContentSchema([], [], { previous: [previous], active: [previous], faucets: [] }).safeParse(
      next,
    ).success,
  ).toBe(false);

  expect(
    buildContentSchema([], [], { previous: [previous], active: [], faucets: [] }).safeParse(next)
      .success,
  ).toBe(true);
});

test.each([
  [
    [
      { archetypeID: 'wolf', weight: 1 },
      { archetypeID: 'wolf', weight: 1 },
    ],
    true,
  ],
  [[], false],
  [
    [
      { archetypeID: 'wolf', weight: 1 },
      { archetypeID: 'unknown', weight: 1 },
    ],
    false,
  ],
  [
    [
      { archetypeID: 'wolf', weight: 1 },
      { archetypeID: 'wolf', weight: 0 },
    ],
    false,
  ],
])('it checks the second pool with entries %j', (entries, expected) => {
  const content = buildContent();
  const encounter = content.encounter;
  const [first] = encounter.pools;
  const schema = buildContentSchema([], []);

  const result = schema.safeParse(
    {
      ...content,
      encounter: { ...encounter, pools: [first, { ...first, id: 'second', entries }] },
    },
    { jitless: true },
  );

  expect(result.success).toBe(expected);
});
