import { expect, onTestFinished, test } from 'bun:test';
import type { ContentDocument } from '@vers/rules';
import { buildContent } from '@vers/rules/fixtures';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { gameShape } from '../tables';
import type { AddVersion } from '../types';
import { createContentStore } from './create-content-store';
import { createVersionAdmission } from './create-version-admission';
import { createVersionStore } from './create-version-store';

async function setupTest() {
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  invariant(opened.kind === 'opened');
  onTestFinished(opened.file.close);

  const store = createVersionStore(opened.file, 3);

  const admission = createVersionAdmission({
    store,
    now: () => 1000,
    replay: { playChains: () => Promise.resolve({ kind: 'match' }) },
    schedule: () => () => {},
  });

  const release = (hash: string, content: ContentDocument | null) => {
    const input: Parameters<AddVersion>[0] = {
      checkedAgainst: null,
      content,
      rulesFile: {
        hash,
        source: `source of ${hash}`,
        results: { shape: 1, lowestAppNumber: 1, chains: [], lastStates: {} },
      },
    };

    return admission.run(input);
  };

  const content = buildContent();

  await release('first', content);

  const live = store.readLive();

  invariant(live);

  return {
    content: { ...content, contentVersion: live.content_version },
    contents: createContentStore(store, admission.run),
    release,
  };
}

test('it makes published content live under the next number, and keeps the older one', async () => {
  const ctx = await setupTest();

  const changed = { ...ctx.content, counted: [] };

  const answer = await ctx.contents.publishContent(changed, 1);
  const live = await ctx.contents.readLive();
  const now = await ctx.contents.readContent(null);
  const before = await ctx.contents.readContent('1');

  expect({ answer, live, now, before }).toStrictEqual({
    answer: { kind: 'published', version: '2' },
    live: { number: 2, fileHash: 'first', contentVersion: '2' },
    now: { kind: 'found', content: { ...changed, contentVersion: '2' } },
    before: { kind: 'found', content: ctx.content },
  });
});

test('it refuses content pulled before another publish as stale', async () => {
  const ctx = await setupTest();

  await ctx.contents.publishContent({ ...ctx.content, counted: [] }, 1);

  const answer = await ctx.contents.publishContent({ ...ctx.content, drops: [] }, 2);

  expect(answer).toStrictEqual({ kind: 'stale', live: '2' });
});

test('it refuses content that was checked on rules since replaced', async () => {
  const ctx = await setupTest();

  await ctx.release('second', null);

  const answer = await ctx.contents.publishContent({ ...ctx.content, counted: [] }, 1);

  expect(answer).toStrictEqual({
    kind: 'replaced',
    live: { number: 2, fileHash: 'second', contentVersion: '1' },
  });
});

test('it answers a repeated publish as it did the first time', async () => {
  const ctx = await setupTest();

  const changed = { ...ctx.content, counted: [] };

  await ctx.contents.publishContent(changed, 1);

  const answer = await ctx.contents.publishContent(changed, 1);
  const live = await ctx.contents.readLive();

  expect([answer, live.number]).toStrictEqual([{ kind: 'published', version: '2' }, 2]);
});

test('it adds no version for content that is live already', async () => {
  const ctx = await setupTest();
  const answer = await ctx.contents.publishContent(ctx.content, 1);
  const live = await ctx.contents.readLive();

  expect([answer, live.number]).toStrictEqual([{ kind: 'published', version: '1' }, 1]);
});

test('it finds no content under a number that was never published', async () => {
  const ctx = await setupTest();
  const answer = await ctx.contents.readContent('9');

  expect(answer).toStrictEqual({ kind: 'not-found' });
});
