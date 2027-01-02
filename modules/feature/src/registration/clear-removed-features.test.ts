import { expect, onTestFinished, test } from 'bun:test';
import { z } from 'zod';
import { createAvatarRows } from '../create-avatar-rows';
import { createReportReader } from '../create-report-reader';
import { openTestFile } from '../test-utils/open-test-file';
import { clearRemovedFeatures } from './clear-removed-features';

function setupTest() {
  const file = openTestFile().file;

  onTestFinished(file.close);

  const counts = (id: string) => createAvatarRows(file, id, 'ada', z.number());
  const notes = (id: string) => createAvatarRows(file, id, 'ada', z.string());

  return { file, counts, notes };
}

test('it clears the rows of a removed feature, so another shape can take the name', () => {
  const ctx = setupTest();

  ctx.counts('counter').update('kills', () => 2);
  ctx.counts('badge').update('kills', () => 3);

  clearRemovedFeatures(ctx.file, { counter: 1 });

  expect([ctx.notes('counter').read('kills'), ctx.counts('badge').read('kills')]).toStrictEqual([
    null,
    3,
  ]);
});

test('it keeps the rows of the feature that took the name when the service starts again', () => {
  const ctx = setupTest();

  clearRemovedFeatures(ctx.file, { counter: 1 });

  ctx.notes('counter').update('kills', () => 'two');

  clearRemovedFeatures(ctx.file, { counter: 1 });

  const kept = ctx.notes('counter').read('kills');

  clearRemovedFeatures(ctx.file, { counter: 2 });

  expect([kept, ctx.notes('counter').read('kills')]).toStrictEqual(['two', null]);
});

test('it drops the place in the reports that the removed feature had reached', () => {
  const ctx = setupTest();
  const reader = createReportReader(ctx.file);

  reader.register({ id: 'counter', figures: [], rowSchema: z.number(), onReport: () => {} });

  clearRemovedFeatures(ctx.file, { counter: 1 });

  expect(reader.readBacklog()).toStrictEqual([]);
});
