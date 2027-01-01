import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unbuilt } from '@vers/caller';
import type { ContentDocument } from '@vers/rules';
import { openBunEngine } from '@vers/sqlite-bun';
import { createLocalContent } from './create-local-content';
import type { LocalContentParts } from './types';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-local-content-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const content: ContentDocument = {
    contentVersion: '1',
    gear: {
      slots: [],
      skills: [{ id: 'weapon', title: 'Swing', leastMilli: 1, mostMilli: 1, attackMs: 1 }],
    },
    stats: [],
    effects: [],
    activities: [],
    encounter: {
      contentVersion: '1',
      archetypes: [],
      pools: [{ id: 'woods', entries: [{ archetypeID: 'wolf', weight: 1 }] }],
      tuning: { growthPercent: 100 },
    },
    avatar: { lines: [] },
    items: { rarities: [], bases: [], affixes: [], crafts: [] },
    counted: [],
    drops: [],
  };

  const parts: Omit<LocalContentParts, 'openEngine' | 'buildRulesFile'> = {
    startingContent: content,
    replay: {
      fightsAtOnce: 1,
      play: unbuilt,
      playChains: () => Promise.resolve({ kind: 'match' }),
    },
    signer: { isSigned: unbuilt },
    random: (byteCount) => crypto.getRandomValues(new Uint8Array(byteCount)),
    clock: { now: () => 1000 },
  };

  const openContent = (source: string) =>
    createLocalContent({
      ...parts,
      openEngine: () => openBunEngine(join(folder, 'game.db')),
      buildRulesFile: () => Promise.resolve({ hash: `hash-of-${source}`, source }),
    });

  return { content, parts, openContent };
}

test('it starts an empty file with the starting content on the given rules', async () => {
  const ctx = setupTest();
  const local = ctx.openContent('one');

  const live = await local.content.readLive();

  expect(live).toStrictEqual({ number: 1, fileHash: 'hash-of-one', contentVersion: '1' });
});

test('it keeps the live rules and content when a checkout with other rules opens the file', async () => {
  const ctx = setupTest();
  const local = ctx.openContent('one');

  const edited: ContentDocument = {
    ...ctx.content,
    activities: [
      {
        id: 'fight',
        title: 'Fight',
        startCostMs: 1,
        maximumMs: 1,
        encounter: { kind: 'arrivals', everyMs: 1, lastsMs: 1 },
      },
    ],
  };

  await local.content.publishContent(edited, 1);

  const later = ctx.openContent('two');

  const [live, stored] = await Promise.all([
    later.content.readLive(),
    later.content.readContent(null),
  ]);

  expect([live, stored]).toStrictEqual([
    { number: 2, fileHash: 'hash-of-one', contentVersion: '2' },
    { kind: 'found', content: { ...edited, contentVersion: '2' } },
  ]);
});

test('it answers calls made at the same time, with one open file at once', async () => {
  const ctx = setupTest();
  const local = ctx.openContent('one');

  const answers = await Promise.all([
    local.content.readLive(),
    local.readRulesFile('hash-of-one'),
    local.content.readContent('1'),
  ]);

  expect(answers).toStrictEqual([
    { number: 1, fileHash: 'hash-of-one', contentVersion: '1' },
    'one',
    { kind: 'found', content: ctx.content },
  ]);
});

test('it answers the next call after a call fails', async () => {
  const ctx = setupTest();
  const local = ctx.openContent('one');

  await expect(local.readRulesFile('unknown')).rejects.toThrow('NOT_FOUND');

  const live = await local.content.readLive();

  expect(live.contentVersion).toBe('1');
});

test('it says how to start again when another program made the file', async () => {
  const ctx = setupTest();

  const local = createLocalContent({
    ...ctx.parts,
    openEngine: () => {
      const engine = openBunEngine(':memory:');

      engine.all('CREATE TABLE other(id INTEGER)', []);

      return engine;
    },
    buildRulesFile: () => Promise.resolve({ hash: 'one', source: 'one' }),
  });

  await expect(local.content.readLive()).rejects.toThrow('Delete the file');
});

test('it prints a fault of its game to the console', async () => {
  const printed = spyOn(console, 'error').mockImplementation(() => {});

  onTestFinished(() => {
    printed.mockRestore();
  });

  const ctx = setupTest();

  const local = createLocalContent({
    ...ctx.parts,
    replay: { ...ctx.parts.replay, playChains: () => Promise.resolve({ kind: 'stopped' }) },
    openEngine: () => openBunEngine(':memory:'),
    buildRulesFile: () => Promise.resolve({ hash: 'one', source: 'one' }),
  });

  await expect(local.content.readLive()).rejects.toThrow();

  expect(printed.mock.calls).toStrictEqual([
    [new Error('The replay service stopped on the chains of a new rules version')],
  ]);
});
