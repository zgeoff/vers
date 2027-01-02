import { expect, test } from 'bun:test';
import * as rules from '@vers/rules';
import type { Rules } from '@vers/rules';
import invariant from 'tiny-invariant';
import woods from '../../starting-content.json';
import { parseContent } from './parse-content';
import { playContent } from './play-content';

function setupTest() {
  const parsed = parseContent(woods);

  invariant(parsed.kind === 'parsed');

  const content = parsed.document;

  const play = (value: unknown, changes: Partial<Rules> = {}) =>
    playContent({ ...rules, ...changes }, { live: content, earlier: [] }, value);

  return { content, play };
}

test.each(woods.activities)('it passes $id of the starting content', (row) => {
  const ctx = setupTest();
  const activities = ctx.content.activities.filter((activity) => activity.id === row.id);
  const content = { ...ctx.content, activities };

  expect(ctx.play(content)).toStrictEqual({ document: content, failures: [] });
});

test('it has more wolves in each stage of the starting run than any before it can roll', () => {
  const ctx = setupTest();
  const [run] = ctx.content.activities;

  invariant(run);

  const sizes = run.stages
    .filter((stage) => stage.kind === 'waves')
    .map((stage) => ({
      least: stage.waveCountMin * stage.waveSizeMin,
      most: stage.waveCountMax * stage.waveSizeMax,
    }));

  expect(sizes).toStrictEqual([
    { least: 2, most: 6 },
    { least: 8, most: 8 },
    { least: 9, most: 12 },
  ]);
});

test('it names the field that no fight can use', () => {
  const ctx = setupTest();
  const play = ctx.play({ ...ctx.content, drops: 'none' });

  expect(play).toStrictEqual({
    document: null,
    failures: [{ where: null, reason: expect.stringMatching(/^drops: /u) }],
  });
});

test('it fails content with no fight to start', () => {
  const ctx = setupTest();
  const content = { ...ctx.content, activities: [] };

  expect(ctx.play(content)).toStrictEqual({
    document: content,
    failures: [
      { where: null, reason: 'The content has no activities, so there is no fight to start.' },
    ],
  });
});

test('it names each place that the rules refuse', () => {
  const ctx = setupTest();

  const play = ctx.play(ctx.content, {
    applyEntry: (input, core, draft) =>
      input.content.activities.length > 0 && draft.kind === 'close-stage'
        ? { kind: 'refused', reason: 'stage-not-over' }
        : rules.applyEntry(input, core, draft),
  });

  const reason = 'The rules refuse fight 0: stage-not-over';

  expect(play.failures).toStrictEqual([
    { where: { activity: 'map-fight', stage: 1, pool: 'woods', difficulty: 1 }, reason },
    { where: { activity: 'map-fight', stage: 1, pool: 'woods', difficulty: 100 }, reason },
    { where: { activity: 'map-fight', stage: 2, pool: 'woods', difficulty: 1 }, reason },
    { where: { activity: 'map-fight', stage: 2, pool: 'woods', difficulty: 100 }, reason },
    { where: { activity: 'map-fight', stage: 3, pool: 'woods', difficulty: 1 }, reason },
    { where: { activity: 'map-fight', stage: 3, pool: 'woods', difficulty: 100 }, reason },
    { where: { activity: 'map-holdout', stage: 1, pool: 'woods', difficulty: 1 }, reason },
    { where: { activity: 'map-holdout', stage: 1, pool: 'woods', difficulty: 100 }, reason },
  ]);
});
