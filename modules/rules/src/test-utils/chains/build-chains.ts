import { buildChain } from '@vers/chain/fixtures';
import { buildStarterContent } from '../../avatar/test-utils/build-starter-content';
import { withStages } from '../../avatar/test-utils/with-stages';
import { withWaves } from '../../avatar/test-utils/with-waves';
import type { ContentDocument, EntryDraft, SharedChain, WearFact } from '../../types';
import { buildContent } from './build-content';

export function buildChains(): ReadonlyArray<SharedChain> {
  const fixture = buildChain();
  const fact = fixture.fact;
  const opening = fixture.opening;
  const closing = fixture.closing;
  const content = buildContent();
  const encounter = content.encounter;
  const [wolf] = encounter.archetypes;

  if (!wolf) {
    throw new Error('Missing wolf');
  }

  const varied: ContentDocument = {
    ...withWaves(content, { waveSizeMax: 3, waveCountMax: 4 }),
    encounter: {
      ...encounter,
      archetypes: [wolf, { ...wolf, id: 'bear', name: 'Bear', baseLife: 30, baseXP: 12 }],
      pools: [
        {
          id: 'woods',
          entries: [
            { archetypeID: 'wolf', weight: 3 },
            { archetypeID: 'bear', weight: 2 },
          ],
        },
      ],
    },
  };

  const defeat: ContentDocument = {
    ...withWaves(content, { waveSizeMin: 2, waveSizeMax: 2 }),
    encounter: {
      ...encounter,
      archetypes: encounter.archetypes.map((enemy) => ({
        ...enemy,
        skills: [{ id: 'weapon', attackMs: 1000, leastMilli: 70_000, mostMilli: 70_000 }],
      })),
    },
  };

  const holdout: ContentDocument = {
    ...content,
    activities: [
      {
        id: 'map-fight',
        title: 'Hold out',
        startCostMs: 5000,
        maximumMs: 60_000,
        stages: [{ kind: 'arrivals', everyMs: 2000, lastsMs: 9000 }],
      },
    ],
  };

  // odd ranges, so that an engine that rounds another way rolls another hit
  const ranged: ContentDocument = {
    ...withWaves(content, { waveSizeMax: 3 }),
    encounter: {
      ...encounter,
      archetypes: [
        {
          ...wolf,
          baseLife: 41,
          skills: [{ id: 'weapon', attackMs: 1000, leastMilli: 2001, mostMilli: 4447 }],
        },
      ],
      tuning: { growthPercent: 37 },
    },
    gear: {
      ...content.gear,
      skills: [
        { id: 'weapon', title: 'Swing', leastMilli: 10_003, mostMilli: 20_011, attackMs: 1250 },
      ],
    },
  };

  const start = {
    kind: opening.kind,
    body: { ...opening.body, worn: {} },
  };

  const sword: WearFact = {
    kind: 'wear',
    id: `${'a'.repeat(64)}:7:rusty-sword`,
    class: 'sword',
    lines: [
      { stat: 'fight/damage', amount: 2000 },
      { stat: 'fight/damage', amount: 739 },
    ],
    rightID: 'right1',
  };

  const vest: WearFact = {
    kind: 'wear',
    id: `${'a'.repeat(64)}:4:leather-vest`,
    class: 'body-armour',
    lines: [{ stat: 'fight/life', amount: 5000 }],
    rightID: 'right2',
  };

  const wearSword = { kind: 'wear', body: { slot: 'weapon', itemID: sword.id } };
  const wearVest = { kind: 'wear', body: { slot: 'body-armour', itemID: vest.id } };
  const takeOffSword = { kind: 'wear', body: { slot: 'weapon', itemID: null } };

  // enough life for a sword to need fewer hits than the starting weapon
  const toughWolf: ContentDocument = {
    ...content,
    encounter: { ...encounter, archetypes: [{ ...wolf, baseLife: 32 }] },
  };

  const chooseSkill = { kind: 'choose-skill', body: { skillID: 'heavy-swing' } };

  const armedStart = {
    ...start,
    body: { ...start.body, worn: { weapon: sword.id, 'body-armour': vest.id } },
  };

  const helmet: WearFact = {
    kind: 'wear',
    id: `${'a'.repeat(64)}:5:cap`,
    class: 'helmet',
    lines: [{ stat: 'fight/life', amount: 3000 }],
    rightID: 'right3',
  };

  const leftRing: WearFact = {
    kind: 'wear',
    id: `${'a'.repeat(64)}:6:band`,
    class: 'ring',
    lines: [{ stat: 'fight/damage', amount: 500 }],
    rightID: 'right4',
  };

  const rightRing: WearFact = { ...leftRing, id: `${'a'.repeat(64)}:8:band`, rightID: 'right5' };
  const ringSlot = { takes: ['ring'], emptyLines: [] };

  const ringed: ContentDocument = {
    ...toughWolf,
    gear: {
      ...content.gear,
      slots: [
        ...content.gear.slots,
        { id: 'helmet', title: 'Helmet', takes: ['helmet'], emptyLines: [] },
        { ...ringSlot, id: 'ring-1', title: 'Left ring' },
        { ...ringSlot, id: 'ring-2', title: 'Right ring' },
      ],
    },
  };

  const trinkets = { helmet: helmet.id, 'ring-1': leftRing.id, 'ring-2': rightRing.id };

  const wearTrinkets = Object.entries(trinkets).map(([slot, itemID]) => ({
    kind: 'wear',
    body: { slot, itemID },
  }));

  const ringedStart = { ...start, body: { ...start.body, worn: trinkets } };
  const ringedFrom = { ...buildFrom(0), puts: [buildWorn(trinkets)] };

  const neighbour = {
    kind: start.kind,
    body: { ...start.body, run: { ...start.body.run, nodeID: '1_0' } },
  };

  const close = {
    kind: closing.kind,
    body: { ...closing.body, lastStepID: null, atMs: 7_200_000 },
  };

  const leave = (atMs: number) => ({ ...close, body: { ...close.body, end: 'left', atMs } });
  const next = { kind: start.kind, body: { run: { kind: 'next' }, marks: [], worn: {} } };
  const closeSecond = { ...close, body: { ...close.body, stageID: '0_0:0:1' } };
  const closeThird = { ...close, body: { ...close.body, stageID: '0_0:0:2' } };
  const endRun = { kind: 'end-run', body: {} };
  const staged = withStages(content, [1, 2, 3]);

  const chain = (
    name: string,
    drafts: ReadonlyArray<EntryDraft>,
    changes: Partial<SharedChain> = {},
  ): SharedChain => ({
    name,
    drafts,
    avatarID: opening.avatarID,
    version: opening.version,
    mapSeed: 0,
    content,
    from: buildFrom(0),
    facts: [fact, { ...fact, id: '1_0' }],
    ...changes,
  });

  return [
    chain('win', [start, close]),
    chain('weighted', [start, close], { content: varied }),
    chain('ranged-hits', [start, close], { content: ranged }),
    chain('defeat-at-cap', [start, close], {
      from: buildFrom(999_999_999_995),
      content: {
        ...defeat,
        encounter: {
          ...defeat.encounter,
          archetypes: defeat.encounter.archetypes.map((enemy) => ({
            ...enemy,
            skills: [
              { id: 'weapon', attackMs: 1000, leastMilli: 700_000_000, mostMilli: 700_000_000 },
            ],
          })),
        },
      },
    }),
    chain('starter', [start, close], {
      content: {
        ...buildStarterContent(),
        activities: withWaves(content, { waveCountMin: 1, waveCountMax: 1 }).activities,
        stats: content.stats,
        effects: content.effects,
        items: content.items,
        drops: [
          {
            enemy: 'wolf',
            gives: [{ kind: 'item', name: 'rusty-sword', needs: null, chance: 1_000_000 }],
          },
        ],
      },
    }),
    chain('lost-progress', [start, close], {
      from: buildFrom(98),
      content: {
        ...defeat,
        encounter: {
          ...defeat.encounter,
          archetypes: defeat.encounter.archetypes.map((enemy) => ({ ...enemy, baseXP: 1 })),
        },
      },
    }),
    chain('defeat', [start, close], { from: buildFrom(50), content: defeat }),
    chain('left-before-a-wave', [start, leave(1)]),
    chain('left-after-a-wave', [start, leave(1500)]),
    chain('left-within-a-wave', [start, leave(1500)], {
      content: withWaves(content, { waveSizeMin: 2, waveSizeMax: 2 }),
    }),
    chain('arrivals', [start, close], { content: holdout }),
    chain('arrivals-left', [start, leave(4500)], { content: holdout }),
    chain('arrivals-defeat', [start, close], {
      from: buildFrom(50),
      content: { ...holdout, encounter: defeat.encounter },
    }),
    chain('start-over', [start, start, { ...close, body: { ...close.body, stageID: '0_0:1:0' } }]),
    chain('level-gained', [start, close], { from: buildFrom(80) }),
    chain('first-clear', [start, close, neighbour]),
    chain('gear', [wearSword, wearVest, armedStart, close], {
      facts: [fact, sword, vest],
      content: toughWolf,
    }),
    chain(
      'gear-during-a-fight',
      [
        start,
        wearSword,
        wearVest,
        chooseSkill,
        close,
        armedStart,
        { ...close, body: { ...close.body, stageID: '0_0:1:0' } },
      ],
      { facts: [fact, sword, vest], content: toughWolf },
    ),
    chain('gear-taken-off', [wearSword, chooseSkill, takeOffSword, start, close], {
      facts: [fact, sword],
      content: toughWolf,
    }),
    chain('wear-not-revealed', [wearSword]),
    chain('wear-wrong-slot', [{ ...wearSword, body: { ...wearSword.body, slot: 'body-armour' } }], {
      facts: [sword],
    }),
    chain('unknown-skill', [{ ...chooseSkill, body: { skillID: 'missing' } }]),
    chain('gear-differs', [wearSword, start], { facts: [fact, sword] }),
    chain('gear-not-revealed', [armedStart]),
    chain('malformed', [{ kind: 'other', body: null }]),
    chain('unknown-activity', [
      { ...start, body: { ...start.body, run: { ...start.body.run, activityID: 'missing' } } },
    ]),
    chain('not-revealed', [start], { facts: [] }),
    chain('unreachable-node', [neighbour]),
    chain('build-differs', [
      {
        ...start,
        body: {
          ...start.body,
          build: {
            level: 1,
            skills: [{ id: 'weapon', leastMilli: 14_000, mostMilli: 14_000, attackMs: 1250 }],
            lines: [
              { stat: 'fight/life', amount: 200_000 },
              { stat: 'fight/damage', amount: 1000 },
            ],
          },
          condition: { lifeMilli: 1 },
        },
      },
    ]),
    chain('stage-not-open', [close]),
    chain('stage-not-over', [start, { kind: closing.kind, body: closing.body }]),
    chain('stage-version-differs', [close], {
      version: 8,
      from: buildFromStage(opening.avatarID),
    }),
    chain('choice-version-differs', [wearSword, chooseSkill], {
      version: 8,
      from: buildFromStage(opening.avatarID),
      facts: [sword],
    }),
    chain(
      'wear-moved-class',
      [
        { ...wearSword, body: { ...wearSword.body, slot: 'body-armour' } },
        { ...start, body: { ...start.body, worn: { 'body-armour': sword.id } } },
      ],
      {
        facts: [fact, sword],
        from: { ...buildFrom(0), puts: [buildWorn({ weapon: sword.id })] },
        content: {
          ...content,
          gear: {
            ...content.gear,
            slots: content.gear.slots.map((slot) => ({
              id: slot.id,
              title: slot.title,
              emptyLines: slot.emptyLines,
              takes: slot.id === 'weapon' ? ['axe'] : ['sword'],
            })),
          },
        },
      },
    ),
    chain('helmet-and-two-rings', [...wearTrinkets, ringedStart, close], {
      facts: [fact, helmet, leftRing, rightRing],
      content: ringed,
    }),

    // the content took the helmet's slot away, and the second ring's takes rings no more
    chain('freed-by-a-start', [ringedStart, close], {
      facts: [fact, helmet, leftRing, rightRing],
      from: ringedFrom,
      content: {
        ...ringed,
        gear: {
          ...ringed.gear,
          slots: [
            ...content.gear.slots,
            { ...ringSlot, id: 'ring-1', title: 'Left ring' },
            { ...ringSlot, id: 'ring-2', title: 'Right ring', takes: ['charm'] },
          ],
        },
      },
    }),
    chain('freed-by-a-choice', [wearSword], {
      facts: [sword, helmet, leftRing, rightRing],
      from: ringedFrom,
      content: toughWolf,
    }),
    chain(
      'taken-out-of-a-lost-slot',
      [
        { kind: 'wear', body: { slot: 'helmet', itemID: null } },
        { kind: 'wear', body: { slot: 'helmet', itemID: null } },
      ],
      { from: ringedFrom, content: toughWolf },
    ),
    chain('wear-lost-slot', [{ kind: 'wear', body: { slot: 'helmet', itemID: helmet.id } }], {
      facts: [helmet],
      from: ringedFrom,
      content: toughWolf,
    }),
    chain('first-stage-won', [start, close], { content: staged }),
    chain('run-won', [start, close, next, closeSecond, next, closeThird], { content: staged }),

    // thirty wolves take all the life in one second
    chain('second-stage-lost', [start, close, next, closeSecond], {
      content: withStages(content, [1, 30, 1]),
    }),
    chain(
      'second-stage-left',
      [
        start,
        close,
        next,
        { ...closeSecond, body: { ...closeSecond.body, end: 'left', atMs: 1500 } },
      ],
      { content: staged },
    ),
    chain(
      'run-ended',
      [start, close, endRun, start, { ...close, body: { ...close.body, stageID: '0_0:1:0' } }],
      { content: staged },
    ),
    chain(
      'gear-at-a-break',
      [
        start,
        close,
        wearSword,
        { ...next, body: { ...next.body, worn: { weapon: sword.id } } },
        closeSecond,
      ],
      { facts: [fact, sword], content: staged },
    ),
    chain('start-at-a-break', [start, close, start], { content: staged }),
    chain('next-with-no-break', [next], { content: staged }),
    chain(
      'next-with-no-break-in-gear',
      [wearSword, { ...next, body: { ...next.body, worn: { weapon: sword.id } } }],
      { facts: [sword], content: staged },
    ),
    chain('end-with-no-break', [endRun], { content: staged }),
    chain('next-stage-gone', [next], {
      from: {
        ...buildFrom(0),
        core: {
          ...buildFrom(0).core,
          runBreak: { activityID: 'map-fight', nodeID: '0_0', nextStage: 1 },
        },
      },
    }),
  ];
}

function buildFrom(xp: number) {
  const core = { shape: 7, xp, playedMs: 0, openStage: null, runBreak: null };

  return { core, puts: [], pay: null };
}

function buildWorn(worn: Readonly<Record<string, string>>) {
  return { key: { kind: 'build', id: 'build' }, value: { shape: 7, worn, skillID: null } };
}

// a stage that version 7 opened
function buildFromStage(avatarID: string) {
  return {
    ...buildFrom(0),
    core: {
      shape: 7,
      xp: 0,
      playedMs: 5000,
      runBreak: null,
      openStage: {
        id: '0_0:0:0',
        version: 7,
        activityID: 'map-fight',
        marks: [],
        worn: [],
        place: { avatarID, nodeID: '0_0', startNumber: 0, stageNumber: 0 },
        input: {
          avatars: [
            {
              build: {
                level: 1,
                lines: [
                  { stat: 'fight/life', amount: 200_000 },
                  { stat: 'fight/damage', amount: 1000 },
                ],
                skills: [{ id: 'weapon', leastMilli: 14_000, mostMilli: 14_000, attackMs: 1250 }],
              },
              condition: { lifeMilli: 200_000 },
            },
          ],
          seed: '6a4f12f57f350326fb569913988c2cfe',
          maximumMs: 1_800_000,
          encounter: {
            kind: 'waves',
            groups: [
              [
                {
                  kind: 'wolf',
                  level: 1,
                  xp: 10,
                  lines: [{ stat: 'fight/life', amount: 15_000 }],
                  skills: [{ id: 'weapon', leastMilli: 10_000, mostMilli: 10_000, attackMs: 1000 }],
                },
              ],
            ],
          },
        },
      },
    },
  };
}
