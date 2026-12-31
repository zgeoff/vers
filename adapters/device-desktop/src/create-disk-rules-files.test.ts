import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createDiskRulesFiles } from './create-disk-rules-files';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'rules-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const source = 'export const rules = 1;';

  const fileHash = new Bun.CryptoHasher('sha256').update(source).digest('hex');

  const downloads: Array<string> = [];

  // what a rules file exports, with nothing behind it
  const rules = Object.fromEntries(
    [
      'applyEntry',
      'buildFightSample',
      'buildStageInput',
      'collectFacts',
      'collectReads',
      'completeDraft',
      'createCore',
      'createStage',
      'pickEntryRole',
      'pickLevel',
      'readCore',
      'readRecord',
      'rollDrops',
    ].map((name) => [name, () => null]),
  );

  return {
    folder,
    source,
    fileHash,
    downloads,
    version: { number: 7, fileHash, contentVersion: 'one', lowestAppNumber: 1, goodForMs: 1000 },
    open: (answer: string | null) =>
      createDiskRulesFiles(
        folder,
        () => Promise.resolve(rules),
        (hash) => {
          downloads.push(hash);

          return Promise.resolve(answer);
        },
      ),
  };
}

test('it downloads a rules file once, and loads it later with no connection', async () => {
  const ctx = setupTest();
  const online = ctx.open(ctx.source);

  const prepared = await online.prepare(ctx.version);

  await online.prepare({ ...ctx.version, number: 8 });

  const loaded = await ctx.open(null).load(7);

  expect(prepared).toStrictEqual({ kind: 'ready' });
  expect(ctx.downloads).toStrictEqual([ctx.fileHash]);
  expect(loaded.kind).toBe('loaded');

  expect(readdirSync(ctx.folder).toSorted()).toStrictEqual(
    [`${ctx.fileHash}.js`, '7.sha256', '8.sha256'].toSorted(),
  );
});

test('it downloads a damaged rules file again', async () => {
  const ctx = setupTest();
  const files = ctx.open(ctx.source);

  await files.prepare(ctx.version);

  writeFileSync(join(ctx.folder, `${ctx.fileHash}.js`), 'export const');

  const damaged = await files.load(7);
  const prepared = await files.prepare(ctx.version);
  const loaded = await files.load(7);

  expect([damaged.kind, prepared.kind, loaded.kind]).toStrictEqual(['not-here', 'ready', 'loaded']);
});

test('it refuses a download that does not match its hash, and keeps none of it', async () => {
  const ctx = setupTest();
  const files = ctx.open('export const rules = 2;');

  const prepared = await files.prepare(ctx.version);
  const loaded = await files.load(7);

  expect({
    kinds: [prepared.kind, loaded.kind],
    kept: readdirSync(ctx.folder),
  }).toStrictEqual({ kinds: ['not-available', 'not-here'], kept: [] });
});
