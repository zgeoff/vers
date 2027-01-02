import { expect, test } from 'bun:test';
import * as rules from '@vers/rules';
import type { ContentDocument, Rules } from '@vers/rules';
import invariant from 'tiny-invariant';
import woods from '../../starting-content.json';
import { parseContent } from './parse-content';
import { playPlace } from './play-place';

function setupTest() {
  const parsed = parseContent(woods);

  invariant(parsed.kind === 'parsed');

  const content = parsed.document;
  const place = { activity: 'map-fight', stage: 1, pool: 'woods', difficulty: 1 };

  const play = (changes: Partial<Rules>, played: ContentDocument = content) =>
    playPlace({ ...rules, ...changes }, played, place);

  return { content, play };
}

test('it plays every fight of a place through a start and a close', () => {
  const ctx = setupTest();
  const kinds: Array<string> = [];

  const played = ctx.play({
    applyEntry(input, core, draft) {
      kinds.push(draft.kind);

      return rules.applyEntry(input, core, draft);
    },
  });

  expect(played).toStrictEqual({ kind: 'played' });

  expect(kinds).toStrictEqual(
    Array.from({ length: 200 }, () => ['open-stage', 'close-stage']).flat(),
  );
});

test('it completes the start of a place once for all its fights', () => {
  const ctx = setupTest();
  const kinds: Array<string> = [];

  ctx.play({
    completeDraft(input, core, draft) {
      kinds.push(draft.kind);

      return rules.completeDraft(input, core, draft);
    },
  });

  expect(kinds).toStrictEqual(['open-stage']);
});

test('it plays a later stage from the break before it, and knows no stage past the last', () => {
  const ctx = setupTest();

  const stages = new Set<string>();

  const watched: Rules = {
    ...rules,
    applyEntry(input, core, draft) {
      const answer = rules.applyEntry(input, core, draft);

      if (answer.kind === 'applied' && answer.core.openStage) {
        stages.add(answer.core.openStage.id);
      }

      return answer;
    },
  };

  const place = { activity: 'map-fight', stage: 3, pool: 'woods', difficulty: 1 };
  const last = playPlace(watched, ctx.content, place);
  const past = playPlace(watched, ctx.content, { ...place, stage: 4 });

  expect({ last, past, stages }).toStrictEqual({
    last: { kind: 'played' },
    past: { kind: 'no-place' },
    stages: new Set([expect.stringMatching(/:0:2$/u)]),
  });
});

test('it fails a place whose close the rules refuse', () => {
  const ctx = setupTest();

  const played = ctx.play({
    applyEntry: (input, core, draft) =>
      draft.kind === 'close-stage'
        ? { kind: 'refused', reason: 'stage-not-over' }
        : rules.applyEntry(input, core, draft),
  });

  expect(played).toStrictEqual({
    kind: 'failed',
    reason: 'The rules refuse fight 0: stage-not-over',
  });
});

test('it names the first fight when the rules crash on the start of a place', () => {
  const ctx = setupTest();

  const played = ctx.play({
    completeDraft() {
      throw new Error('no avatar');
    },
  });

  expect(played).toStrictEqual({ kind: 'failed', reason: 'Fight 0 crashes: no avatar' });
});

test('it fails a place whose entry is over 32 KiB', () => {
  const ctx = setupTest();

  const played = ctx.play({
    applyEntry(input, core, draft) {
      const answer = rules.applyEntry(input, core, draft);

      const puts = Array.from({ length: 1000 }, (_, index) => ({
        key: { kind: 'node' as const, id: `${index}_0` },
        value: 'a'.repeat(33),
      }));

      return answer.kind === 'applied' ? { ...answer, puts } : answer;
    },
  });

  expect(played).toStrictEqual({
    kind: 'failed',
    reason: 'Fight 0 crashes: Entry exceeds 32 KiB',
  });
});

test('it fails a pool with an enemy too rare to roll that has no life', () => {
  const ctx = setupTest();
  const [wolf] = ctx.content.encounter.archetypes;

  invariant(wolf);

  const lines = [{ stat: 'fight/life', amount: -1000 * wolf.baseLife }] as const;

  const played = ctx.play(
    {},
    {
      ...ctx.content,
      encounter: {
        ...ctx.content.encounter,
        archetypes: [wolf, { ...wolf, id: 'rare', lines }],
        pools: [
          {
            id: 'woods',
            entries: [
              { archetypeID: 'wolf', weight: 1_000_000 },
              { archetypeID: 'rare', weight: 1 },
            ],
          },
        ],
      },
    },
  );

  expect(played).toStrictEqual({
    kind: 'failed',
    reason: 'A fight against only rare is refused: an enemy has under one point of life',
  });
});

test('it fails a place whose fights reach the longest time', () => {
  const ctx = setupTest();

  const played = ctx.play({
    createStage: (input, options) => rules.createStage({ ...input, maximumMs: 10 }, options),
    applyEntry: (input, core, draft) => rules.applyEntry({ ...input, stage: null }, core, draft),
  });

  expect(played).toStrictEqual({
    kind: 'failed',
    reason: 'Fight 0 reaches the longest time a fight may have',
  });
});

test('it measures an opening entry with values as long as a player has', () => {
  const ctx = setupTest();
  const [activity] = ctx.content.activities;

  invariant(activity);

  // the entry would still fit with a short avatar ID and a short history ID
  const id = 'a'.repeat(15_617);

  const played = playPlace(
    rules,
    { ...ctx.content, activities: [{ ...activity, id }] },
    { activity: id, stage: 1, pool: 'woods', difficulty: 1 },
  );

  expect(played).toMatchObject({
    kind: 'failed',
    reason: expect.stringContaining('Entry exceeds 32 KiB'),
  });
});
