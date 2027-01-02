import { expect, test } from 'bun:test';
import { buildStarterContent } from '../test-utils/build-starter-content';
import type { ContentDocument, Sources, StageStart } from '../types';
import { buildStageInput } from './build-stage-input';

function setupTest() {
  const starter = buildStarterContent();

  const content: ContentDocument = {
    ...starter,
    activities: [
      {
        id: 'map-fight',
        title: 'Clear the waves',
        startCostMs: 5000,
        maximumMs: 1_800_000,
        stages: [
          { kind: 'waves', waveCountMin: 1, waveCountMax: 1, waveSizeMin: 1, waveSizeMax: 1 },
          { kind: 'waves', waveCountMin: 1, waveCountMax: 1, waveSizeMin: 2, waveSizeMax: 2 },
        ],
      },
      {
        id: 'map-holdout',
        title: 'Hold out',
        startCostMs: 5000,
        maximumMs: 60_000,
        stages: [{ kind: 'arrivals', everyMs: 4000, lastsMs: 9000 }],
      },
    ],
  };

  const place = { avatarID: 'avatar1', nodeID: '0_0', startNumber: 0, stageNumber: 0 };

  const body: StageStart = {
    activityID: 'map-fight',
    build: {
      level: 1,
      lines: [{ stat: 'fight/life', amount: 200_000 }],
      skills: [{ id: 'weapon', leastMilli: 15_000, mostMilli: 15_000, attackMs: 1250 }],
    },
    condition: { lifeMilli: 200_000 },
  };

  const sources: Sources = {
    content,
    mapSeed: 0,
    facts: {
      read: (key) => ({
        kind: 'revealed-node',
        id: key.id,
        contentsRoll: 7,
        seed: '000102030405060708090a0b0c0d0e0f',
      }),
    },
  };

  return { body, place, sources };
}

test('it opens the step four wolf at the seed of the committed fact', () => {
  const example = setupTest();
  const input = buildStageInput(example.sources, example.place, example.body);

  expect(input).toStrictEqual({
    seed: '6a4f12f57f350326fb569913988c2cfe',
    maximumMs: 1_800_000,
    avatars: [{ build: example.body.build, condition: example.body.condition }],
    encounter: {
      kind: 'waves',
      groups: [
        [
          {
            kind: 'wolf',
            level: 1,
            xp: 10,
            lines: [{ stat: 'fight/life', amount: 30_000 }],
            skills: [{ id: 'weapon', leastMilli: 10_000, mostMilli: 10_000, attackMs: 1000 }],
          },
        ],
      ],
    },
  });
});

test('it chooses pool seven modulo two and scales life, damage and XP at ring three', () => {
  const example = setupTest();
  const content = example.sources.content;
  const encounter = content.encounter;
  const [original] = encounter.archetypes;

  if (!original) {
    throw new Error('Expected a wolf');
  }

  const varied: ContentDocument = {
    ...content,
    encounter: {
      ...encounter,
      archetypes: [original, { ...original, id: 'bear', baseXP: 12 }],
      pools: [encounter.pools[0], { id: 'den', entries: [{ archetypeID: 'bear', weight: 2 }] }],
    },
  };

  const place = { ...example.place, nodeID: '2_-3' };
  const input = buildStageInput({ ...example.sources, content: varied }, place, example.body);

  expect(input.encounter).toStrictEqual({
    kind: 'waves',
    groups: [
      [
        {
          kind: 'bear',
          level: 1,
          xp: 36,
          lines: [{ stat: 'fight/life', amount: 90_000 }],
          skills: [{ id: 'weapon', leastMilli: 30_000, mostMilli: 30_000, attackMs: 1000 }],
        },
      ],
    ],
  });
});

test('it takes the waves of a later stage from its own policy, at another seed', () => {
  const example = setupTest();
  const place = { ...example.place, stageNumber: 1 };
  const input = buildStageInput(example.sources, place, example.body);

  const wolf = {
    kind: 'wolf',
    level: 1,
    xp: 10,
    lines: [{ stat: 'fight/life', amount: 30_000 }],
    skills: [{ id: 'weapon', leastMilli: 10_000, mostMilli: 10_000, attackMs: 1000 }],
  } as const;

  expect(input).toStrictEqual({
    seed: expect.not.stringMatching('6a4f12f57f350326fb569913988c2cfe'),
    maximumMs: 1_800_000,
    avatars: [{ build: example.body.build, condition: example.body.condition }],
    encounter: { kind: 'waves', groups: [[wolf, wolf]] },
  });
});

test('it sends a wolf at the start and at each interval before the time runs out', () => {
  const example = setupTest();

  const input = buildStageInput(example.sources, example.place, {
    ...example.body,
    activityID: 'map-holdout',
  });

  const wolf = {
    kind: 'wolf',
    level: 1,
    xp: 10,
    lines: [{ stat: 'fight/life', amount: 30_000 }],
    skills: [{ id: 'weapon', leastMilli: 10_000, mostMilli: 10_000, attackMs: 1000 }],
  } as const;

  expect(input.encounter).toStrictEqual({
    kind: 'arrivals',
    everyMs: 4000,
    lastsMs: 9000,
    groups: [[wolf], [wolf], [wolf]],
  });
});
