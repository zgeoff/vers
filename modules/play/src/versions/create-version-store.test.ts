import { expect, onTestFinished, test } from 'bun:test';
import type { ContentDocument } from '@vers/rules';
import { buildContent } from '@vers/rules/fixtures';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { removeRulesFiles } from '../copy/remove-rules-files';
import { play } from '../storage/play';
import { gameShape } from '../tables';
import type { AddVersion, ContentInput } from '../types';
import { createVersionStore } from './create-version-store';

function setupTest() {
  const opened = openFile(openBunEngine(':memory:'), gameShape);

  invariant(opened.kind === 'opened');

  const file = opened.file;

  onTestFinished(file.close);

  const content = buildContent();

  const buildInput = (
    hash: string | null,
    document: Partial<ContentDocument> | null,
    checkedAgainst: number | null = null,
    kind: ContentInput['kind'] = 'published',
  ): Parameters<AddVersion>[0] => ({
    checkedAgainst,
    content: document && { kind, document: { ...content, ...document } },
    rulesFile:
      hash === null
        ? null
        : {
            hash,
            source: `source of ${hash}`,
            results: { shape: 1, lowestAppNumber: 1, chains: [], lastStates: {} },
          },
  });

  return {
    file,
    content,
    notHeld: { held_at_ms: null, hold_started_at_ms: null, hold_ended_at_ms: null },
    buildInput,
    store: createVersionStore(file, 3),
    add(store: ReturnType<typeof createVersionStore>, hash: string, nowMs: number) {
      const next = store.readNext(buildInput(hash, {}));

      invariant(next.kind === 'next');

      return store.writeVersion(next, nowMs);
    },
  };
}

test('it keeps a replaced version beside the live one for three days', () => {
  const windowMs = 259_200_000;
  const ctx = setupTest();

  ctx.add(ctx.store, 'first', 1000);
  ctx.add(ctx.store, 'second', 5000);

  const read = (nowMs: number) =>
    ctx.store
      .readVersions(ctx.notHeld, null, nowMs)
      .map((version) => [version.number, version.goodForMs]);

  expect([read(5000), read(4999 + windowMs), read(5000 + windowMs)]).toStrictEqual([
    [
      [2, windowMs],
      [1, windowMs],
    ],
    [
      [2, windowMs],
      [1, 1],
    ],
    [[2, windowMs]],
  ]);
});

test('it still reads the rules of a version whose days are over', () => {
  const ctx = setupTest();

  ctx.add(ctx.store, 'first', 1000);
  ctx.add(ctx.store, 'second', 5000);

  expect(ctx.store.readRules(1)).toStrictEqual({
    rulesFile: { hash: 'first', source: 'source of first' },
    content: ctx.content,
  });
});

test('it numbers changed content itself', () => {
  const ctx = setupTest();

  ctx.add(ctx.store, 'first', 1000);

  const changed = { contentVersion: 'draft', counted: [] };
  const next = ctx.store.readNext(ctx.buildInput(null, changed, 1));

  invariant(next.kind === 'next');

  const added = ctx.store.writeVersion(next, 2000);

  expect([added, ctx.store.readContent('2')]).toStrictEqual([
    { kind: 'added', number: 2, contentVersion: '2' },
    { ...ctx.content, contentVersion: '2', counted: [] },
  ]);
});

test('it adds nothing for content that differs only in its number', () => {
  const ctx = setupTest();

  ctx.add(ctx.store, 'first', 1000);

  expect(ctx.store.readNext(ctx.buildInput(null, { contentVersion: 'new' }, 1))).toStrictEqual({
    kind: 'unchanged',
    number: 1,
  });
});

test('it offers a chain no version older than its last entry', () => {
  const ctx = setupTest();

  ctx.add(ctx.store, 'first', 1000);
  ctx.add(ctx.store, 'second', 2000);
  ctx.add(ctx.store, 'third', 3000);

  const versions = ctx.store.readVersions(ctx.notHeld, 2, 3000);

  expect(versions.map((version) => version.number)).toStrictEqual([3, 2]);
});

test('it keeps the content for the first rules file of a new play format', () => {
  const ctx = setupTest();

  ctx.add(ctx.store, 'first', 1000);

  const store = createVersionStore(ctx.file, 4);

  expect(store.readNext(ctx.buildInput('second', null))).toStrictEqual({
    kind: 'next',
    fileHash: 'second',
    source: 'source of second',
    isNewFile: true,
    lowestAppNumber: 1,
    content: { ...ctx.content, contentVersion: '1' },
    released: null,
  });
});

test('it puts what a release changed into the published content, as one version', () => {
  const ctx = setupTest();
  const counted = ctx.content.counted;
  const gold = { name: 'gold', title: 'Gold', trades: true, most: 1000 } as const;

  const run = (input: Parameters<AddVersion>[0], nowMs: number) => {
    const next = ctx.store.readNext(input);

    invariant(next.kind === 'next');

    return ctx.store.writeVersion(next, nowMs);
  };

  run(ctx.buildInput('first', {}, null, 'released'), 1000);
  run(ctx.buildInput(null, { drops: [] }, 1), 2000);

  const release = { counted: [...counted, gold] };
  const added = run(ctx.buildInput('second', release, 2, 'released'), 3000);

  expect({
    added,
    live: ctx.store.readRules(3),
    released: ctx.store.readReleased(),
  }).toStrictEqual({
    added: { kind: 'added', number: 3, contentVersion: '3' },
    live: {
      rulesFile: { hash: 'second', source: 'source of second' },
      content: { ...ctx.content, ...release, drops: [], contentVersion: '3' },
    },
    released: { ...ctx.content, ...release },
  });
});

test('it starts an empty game from the whole image', () => {
  const ctx = setupTest();
  const image = ctx.buildInput('image', {});

  expect(ctx.store.readFirst(image)).toStrictEqual(image);
});

test('it adds nothing from an older image once a release is live', () => {
  const ctx = setupTest();

  ctx.add(ctx.store, 'image', 1000);
  ctx.add(ctx.store, 'released', 2000);

  expect(ctx.store.readFirst(ctx.buildInput('image', {}))).toBeNull();
});

test('it takes the image of a new play format as a release over the published content', () => {
  const ctx = setupTest();
  const image = ctx.buildInput('second', {}, null, 'released');

  ctx.add(ctx.store, 'first', 1000);

  const store = createVersionStore(ctx.file, 4);

  expect(store.readFirst(image)).toStrictEqual(image);
});

test('it keeps no rules file of an older play format', () => {
  const ctx = setupTest();

  ctx.add(ctx.store, 'first', 1000);

  const store = createVersionStore(ctx.file, 4);

  expect(store.readNext(ctx.buildInput(null, null))).toStrictEqual({ kind: 'not-checked' });
});

test('it refuses a change that was checked against an older version', () => {
  const ctx = setupTest();

  ctx.add(ctx.store, 'first', 1000);
  ctx.add(ctx.store, 'second', 2000);

  expect(ctx.store.readNext(ctx.buildInput('third', null, 1))).toStrictEqual({
    kind: 'stale',
    live: 2,
  });
});

test('it adds nothing from content alone while the game holds no version', () => {
  const ctx = setupTest();

  expect(ctx.store.readNext(ctx.buildInput(null, {}))).toStrictEqual({
    kind: 'not-checked',
  });
});

test('it ends every version of an older play format, and adds the same file again', () => {
  const ctx = setupTest();

  ctx.add(ctx.store, 'first', 1000);

  const store = createVersionStore(ctx.file, 4);
  const before = [store.readLive(), store.readVersions(ctx.notHeld, null, 1000)];
  const added = ctx.add(store, 'first', 2000);
  const live = store.readLive();

  expect([before, added, live?.number]).toStrictEqual([
    [null, []],
    { kind: 'added', number: 2, contentVersion: '1' },
    2,
  ]);
});

test('it takes the rules file that an emptied row stands for', () => {
  const ctx = setupTest();

  ctx.add(ctx.store, 'first', 1000);

  ctx.file.run((tx) => {
    removeRulesFiles(tx);

    tx.all(play.updateTable('play_rules_versions').set({ play_format: 0 }));
  });

  const reopened = createVersionStore(ctx.file, 3);

  ctx.add(reopened, 'first', 2000);

  expect(reopened.readRulesFile('first')).toStrictEqual({
    hash: 'first',
    source: 'source of first',
  });
});
