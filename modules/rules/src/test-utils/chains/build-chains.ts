import { buildChain } from '@vers/chain/fixtures';
import { buildStarterContent } from '../../avatar/test-utils/build-starter-content';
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
    ...content,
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
      tuning: { ...encounter.tuning, waveSizeMax: 3, waveCountMax: 4 },
    },
  };

  const defeat: ContentDocument = {
    ...content,
    encounter: {
      ...encounter,
      archetypes: encounter.archetypes.map((enemy) => ({
        ...enemy,
        skills: [{ id: 'weapon', attackMs: 1000, damageMilli: 70_000 }],
      })),
      tuning: { ...encounter.tuning, waveSizeMin: 2, waveSizeMax: 2 },
    },
  };

  const holdout: ContentDocument = {
    ...content,
    activities: [
      {
        id: 'map-fight',
        startCostMs: 5000,
        maximumMs: 60_000,
        encounter: { kind: 'arrivals', everyMs: 2000, lastsMs: 9000 },
      },
    ],
  };

  const start = {
    kind: opening.kind,
    body: { ...opening.body, weapon: null, 'body-armour': null },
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
    body: { ...start.body, weapon: sword.id, 'body-armour': vest.id },
  };

  const neighbour = {
    kind: start.kind,
    body: { ...start.body, run: { ...start.body.run, nodeID: '1_0' } },
  };

  const close = {
    kind: closing.kind,
    body: { ...closing.body, lastStepID: null, atMs: 7_200_000 },
  };

  const leave = (atMs: number) => ({ ...close, body: { ...close.body, end: 'left', atMs } });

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
    chain('defeat-at-cap', [start, close], {
      from: buildFrom(999_999_999_995),
      content: {
        ...defeat,
        encounter: {
          ...defeat.encounter,
          archetypes: defeat.encounter.archetypes.map((enemy) => ({
            ...enemy,
            skills: [{ id: 'weapon', attackMs: 1000, damageMilli: 700_000_000 }],
          })),
        },
      },
    }),
    chain('starter', [start, close], {
      content: {
        ...buildStarterContent(),
        activities: content.activities,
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
      content: {
        ...content,
        encounter: {
          ...encounter,
          tuning: { ...encounter.tuning, waveSizeMin: 2, waveSizeMax: 2 },
        },
      },
    }),
    chain('arrivals', [start, close], { content: holdout }),
    chain('arrivals-left', [start, leave(4500)], { content: holdout }),
    chain('arrivals-defeat', [start, close], {
      from: buildFrom(50),
      content: { ...holdout, encounter: { ...defeat.encounter, tuning: encounter.tuning } },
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
            skills: [{ id: 'weapon', damageMilli: 14_000, attackMs: 1250 }],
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
        { ...start, body: { ...start.body, 'body-armour': sword.id } },
      ],
      {
        facts: [fact, sword],
        from: {
          ...buildFrom(0),
          puts: [
            {
              key: { kind: 'build', id: 'build' },
              value: { shape: 3, weapon: sword.id, 'body-armour': null, skillID: null },
            },
          ],
        },
        content: {
          ...content,
          gear: { ...content.gear, slots: [{ class: 'sword', slot: 'body-armour' }] },
        },
      },
    ),
  ];
}

function buildFrom(xp: number) {
  return { core: { shape: 3, xp, playedMs: 0, openStage: null }, puts: [], pay: null };
}

// a stage that version 7 opened
function buildFromStage(avatarID: string) {
  return {
    ...buildFrom(0),
    core: {
      shape: 3,
      xp: 0,
      playedMs: 5000,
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
                skills: [{ id: 'weapon', damageMilli: 14_000, attackMs: 1250 }],
              },
              condition: { lifeMilli: 200_000 },
            },
          ],
          seed: '6a4f12f57f350326fb569913988c2cfe',
          maximumMs: 1_800_000,
          encounter: {
            kind: 'waves',
            waves: [
              [
                {
                  kind: 'wolf',
                  level: 1,
                  xp: 10,
                  lines: [{ stat: 'fight/life', amount: 15_000 }],
                  skills: [{ id: 'weapon', damageMilli: 10_000, attackMs: 1000 }],
                },
              ],
            ],
          },
        },
      },
    },
  };
}
