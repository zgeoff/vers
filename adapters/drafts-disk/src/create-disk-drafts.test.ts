import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { readdir, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDiskDrafts } from './create-disk-drafts';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'vers-drafts-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const folder = join(root, 'drafts');
  const pool = { id: 'woods', entries: [{ archetypeID: 'wolf', weight: 1 }] } as const;
  const skill = { id: 'weapon', title: 'Swing', leastMilli: 1, mostMilli: 1, attackMs: 1 };

  const content = {
    contentVersion: '1',
    gear: { slots: [], skills: [skill] as const },
    stats: [],
    effects: [],
    activities: [],
    encounter: {
      contentVersion: '1',
      archetypes: [],
      pools: [pool] as const,
      tuning: {
        waveCountMin: 1,
        waveCountMax: 5,
        waveSizeMin: 1,
        waveSizeMax: 4,
        growthPercent: 100,
      },
    },
    avatar: { lines: [] },
    items: { rarities: [], bases: [], affixes: [], crafts: [] },
    counted: [],
    drops: [],
  };

  return { folder, content, drafts: createDiskDrafts(folder) };
}

test('it lists no drafts before the first save', async () => {
  const ctx = setupTest();

  const listed = await ctx.drafts.list();

  expect(listed).toStrictEqual([]);
});

test('it reads back what it wrote, from another opening of the folder', async () => {
  const ctx = setupTest();

  const saved = await ctx.drafts.write('harder-wolves', ctx.content);

  const later = createDiskDrafts(ctx.folder);

  const [read, listed] = await Promise.all([later.read('harder-wolves'), later.list()]);

  expect(read).toStrictEqual(ctx.content);
  expect(listed).toStrictEqual([saved]);
});

test('it lists the other drafts when one is gone by the time it is read', async () => {
  const ctx = setupTest();

  const saved = await ctx.drafts.write('kept', ctx.content);

  // a link to nothing is in the folder's list, and reading it finds no file
  await symlink(join(ctx.folder, 'nothing'), join(ctx.folder, 'removed.json'));

  const listed = await ctx.drafts.list();

  expect(listed).toStrictEqual([saved]);
});

test('it replaces a draft and leaves no other file behind', async () => {
  const ctx = setupTest();

  await ctx.drafts.write('wolves', ctx.content);
  await ctx.drafts.write('wolves', { ...ctx.content, contentVersion: '9' });

  const [read, files] = await Promise.all([ctx.drafts.read('wolves'), readdir(ctx.folder)]);

  expect(read).toMatchObject({ contentVersion: '9' });
  expect(files).toStrictEqual(['wolves.json']);
});

test('it removes a draft, and reads null for a name with none', async () => {
  const ctx = setupTest();

  await ctx.drafts.write('wolves', ctx.content);
  await ctx.drafts.remove('wolves');

  const read = await ctx.drafts.read('wolves');

  expect(read).toBeNull();
});

test('it leaves out files that are not drafts', async () => {
  const ctx = setupTest();

  await ctx.drafts.write('wolves', ctx.content);

  await writeFile(join(ctx.folder, 'notes.txt'), 'x');
  await writeFile(join(ctx.folder, 'wolves.json.1.tmp'), '{');

  const listed = await ctx.drafts.list();

  expect(listed.map((draft) => draft.name)).toStrictEqual(['wolves']);
});

test('it refuses a name that would leave its folder', async () => {
  const ctx = setupTest();

  await expect(ctx.drafts.read('../wolves')).rejects.toThrow('Expected a draft name');
});
