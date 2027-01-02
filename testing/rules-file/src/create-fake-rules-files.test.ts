import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createDiskRulesFiles } from '@vers/device-desktop';
import { createFakeRulesFiles } from './create-fake-rules-files';
import { readRules } from './read-rules';
import { runRulesBuild } from './run-rules-build';

async function setupTest(kind: 'disk' | 'fake') {
  await mkdir(resolve(import.meta.dir, '../../../tmp'), { recursive: true });

  const directory = await mkdtemp(resolve(import.meta.dir, '../../../tmp/rules-files-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const available = new Map<string, string>();

  const open = () =>
    kind === 'disk'
      ? createDiskRulesFiles(directory, readRules, () => Promise.resolve(null))
      : createFakeRulesFiles(available);

  const files = open();

  const file = await runRulesBuild();

  const version = {
    number: 7,
    fileHash: file.hash,
    contentVersion: '1',
    goodForMs: 0,
    lowestAppNumber: 1,
  };

  const write = async (hash: string, source: string) => {
    if (kind === 'disk') {
      await writeFile(resolve(directory, `${hash}.js`), source);
    } else {
      available.set(hash, source);
    }
  };

  const remove = async () => {
    if (kind === 'disk') {
      await rm(resolve(directory, `${file.hash}.js`));
    } else {
      available.delete(file.hash);
    }
  };

  return { directory, files, version, file, open, write, remove };
}

test.each(['disk', 'fake'] as const)(
  'it prepares two versions of the same %s file',
  async (kind) => {
    const ctx = await setupTest(kind);

    await ctx.write(ctx.file.hash, ctx.file.source);

    await expect(ctx.files.load(7)).resolves.toStrictEqual({ kind: 'not-here' });
    await expect(ctx.files.prepare(ctx.version)).resolves.toStrictEqual({ kind: 'ready' });
    await expect(ctx.files.prepare(ctx.version)).resolves.toStrictEqual({ kind: 'ready' });

    await expect(
      ctx.files.prepare({ ...ctx.version, number: 8, contentVersion: '2' }),
    ).resolves.toStrictEqual({ kind: 'ready' });

    const loaded = await Promise.all([ctx.files.load(7), ctx.files.load(8)]);

    const core = { shape: 7, playedMs: 0, xp: 0, openStage: null, runBreak: null };

    expect(
      loaded.map((item) => (item.kind === 'loaded' ? item.rules.createCore() : null)),
    ).toStrictEqual([core, core]);

    await expect(ctx.files.load(9)).resolves.toStrictEqual({ kind: 'not-here' });
  },
);

test.each(['disk', 'fake'] as const)(
  'it rejects missing or damaged %s bytes before and after preparation',
  async (kind) => {
    const ctx = await setupTest(kind);

    const damaged = `${ctx.file.source} `;

    await expect(ctx.files.prepare(ctx.version)).resolves.toStrictEqual({ kind: 'not-available' });

    await ctx.write(ctx.file.hash, damaged);

    await expect(ctx.files.prepare(ctx.version)).resolves.toStrictEqual({ kind: 'not-available' });

    await ctx.write(ctx.file.hash, ctx.file.source);

    await expect(ctx.files.load(7)).resolves.toStrictEqual({ kind: 'not-here' });

    await ctx.files.prepare(ctx.version);
    await ctx.write(ctx.file.hash, damaged);

    await expect(ctx.files.load(7)).resolves.toStrictEqual({ kind: 'not-here' });
    await expect(ctx.files.prepare(ctx.version)).resolves.toStrictEqual({ kind: 'not-available' });

    await ctx.remove();

    await expect(ctx.files.load(7)).resolves.toStrictEqual({ kind: 'not-here' });

    await ctx.write(ctx.file.hash, ctx.file.source);

    await expect(ctx.files.load(7)).resolves.toMatchObject({ kind: 'loaded' });
  },
);

test.each(['disk', 'fake'] as const)(
  'it refuses broken %s exports and conflicting assignments',
  async (kind) => {
    const ctx = await setupTest(kind);

    const answers = [];

    for (const source of ['export const unrelated=1;', 'export const =;']) {
      const fileHash = new Bun.CryptoHasher('sha256').update(source).digest('hex');

      await ctx.write(fileHash, source);

      const result = await ctx.files.prepare({ ...ctx.version, fileHash });

      answers.push(result.kind);
    }

    expect(answers).toStrictEqual(['not-available', 'not-available']);

    await expect(
      ctx.files.prepare({ ...ctx.version, fileHash: '../invalid' }),
    ).resolves.toStrictEqual({ kind: 'not-available' });

    await ctx.write(ctx.file.hash, ctx.file.source);
    await ctx.files.prepare(ctx.version);

    const changed = `${ctx.file.source} `;

    const hash = new Bun.CryptoHasher('sha256').update(changed).digest('hex');

    await ctx.write(hash, changed);

    await expect(ctx.files.prepare({ ...ctx.version, fileHash: hash })).resolves.toStrictEqual({
      kind: 'not-available',
    });

    await expect(ctx.files.load(7)).resolves.toMatchObject({ kind: 'loaded' });
  },
);

test('it reopens a prepared disk version without the original caller', async () => {
  const ctx = await setupTest('disk');

  await ctx.write(ctx.file.hash, ctx.file.source);
  await ctx.files.prepare(ctx.version);

  await expect(ctx.open().load(ctx.version.number)).resolves.toMatchObject({ kind: 'loaded' });
});

test('it checks the disk hash before running the module importer', async () => {
  const ctx = await setupTest('disk');

  await ctx.write(ctx.file.hash, `${ctx.file.source} `);

  const calls: Array<string> = [];

  const files = createDiskRulesFiles(
    ctx.directory,
    (source) => {
      calls.push(source);

      return readRules(source);
    },
    () => Promise.resolve(null),
  );

  await expect(files.prepare(ctx.version)).resolves.toStrictEqual({ kind: 'not-available' });

  expect(calls).toHaveLength(0);
});

test('it refuses a broken disk mapping until the verified assignment is restored', async () => {
  const ctx = await setupTest('disk');

  await ctx.write(ctx.file.hash, ctx.file.source);
  await ctx.files.prepare(ctx.version);

  await writeFile(resolve(ctx.directory, '7.sha256'), 'broken');

  const reopened = ctx.open();

  await expect(reopened.load(7)).resolves.toStrictEqual({ kind: 'not-here' });
  await expect(reopened.prepare(ctx.version)).resolves.toStrictEqual({ kind: 'not-available' });

  await writeFile(resolve(ctx.directory, '7.sha256'), ctx.version.fileHash);

  await expect(reopened.prepare(ctx.version)).resolves.toStrictEqual({ kind: 'ready' });
  await expect(reopened.load(7)).resolves.toMatchObject({ kind: 'loaded' });
});

test.each(['disk', 'fake'] as const)(
  'it keeps the first version mapping when two %s preparations race',
  async (kind) => {
    const ctx = await setupTest(kind);

    const source = `${ctx.file.source} `;

    const fileHash = new Bun.CryptoHasher('sha256').update(source).digest('hex');

    await ctx.write(ctx.file.hash, ctx.file.source);
    await ctx.write(fileHash, source);

    const outcomes = await Promise.all([
      ctx.files.prepare(ctx.version),
      ctx.files.prepare({ ...ctx.version, fileHash }),
    ]);

    expect(outcomes.map((item) => item.kind).toSorted()).toStrictEqual(['not-available', 'ready']);

    await expect(ctx.files.load(7)).resolves.toMatchObject({ kind: 'loaded' });
  },
);
