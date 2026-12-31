import 'fake-indexeddb/auto';
import { expect, onTestFinished, spyOn, test } from 'bun:test';
import { createBrowserRulesFiles } from './create-browser-rules-files';
import { withInstall } from './with-install';

function setupTest() {
  const name = crypto.randomUUID();
  const source = 'export const rules = 1;';

  const fileHash = new Bun.CryptoHasher('sha256').update(source).digest('hex');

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
    ].map((key) => [key, () => null]),
  );

  return {
    source,
    version: { number: 7, fileHash, contentVersion: 'one', lowestAppNumber: 1, goodForMs: 1000 },
    open: (answer: string | null) =>
      createBrowserRulesFiles({
        name,
        importRules: () => Promise.resolve(rules),
        readSource: () => Promise.resolve(answer),
      }),
    readKept: () => withInstall(name, (database) => database.getAllKeys('file')),
  };
}

test('it downloads a rules file, and loads it later with no connection', async () => {
  const ctx = setupTest();

  const prepared = await ctx.open(ctx.source).prepare(ctx.version);
  const loaded = await ctx.open(null).load(7);

  expect([prepared.kind, loaded.kind]).toStrictEqual(['ready', 'loaded']);
});

test('it refuses a download that does not match its hash, and keeps none of it', async () => {
  const ctx = setupTest();

  const prepared = await ctx.open('export const rules = 2;').prepare(ctx.version);
  const kept = await ctx.readKept();

  expect({ prepared, kept }).toStrictEqual({ prepared: { kind: 'not-available' }, kept: [] });
});

test('it has no rules file when the disk is full, and downloads it once there is room', async () => {
  const ctx = setupTest();
  const files = ctx.open(ctx.source);

  const put = spyOn(IDBObjectStore.prototype, 'put').mockImplementation(() => {
    throw new DOMException('no room', 'QuotaExceededError');
  });

  onTestFinished(() => {
    put.mockRestore();
  });

  const full = await files.prepare(ctx.version);

  put.mockRestore();

  const roomy = await files.prepare(ctx.version);

  expect([full.kind, roomy.kind]).toStrictEqual(['not-available', 'ready']);
});
