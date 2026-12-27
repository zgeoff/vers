import { expect, onTestFinished, test } from 'bun:test';
import {
  link,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { resolve } from 'node:path';
import { prepareHermes } from './prepare-hermes';
import { runCommand } from './run-command';
import { runHermes } from './run-hermes';

async function setupTest() {
  const root = resolve(import.meta.dir, '../../../../tmp');

  await mkdir(root, { recursive: true });

  const directory = await mkdtemp(resolve(root, 'hermes-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const archive = resolve(directory, 'hermes-v260318099.0.9-linux-x64.tar.xz');

  await mkdir(resolve(directory, 'bin'));

  const files = ['bin/hermes', 'LICENSE', 'THIRD_PARTY_NOTICES', 'BUILDINFO'];

  for (const name of files) {
    await writeFile(resolve(directory, name), name);
  }

  const pack = async (extra: Array<string> = []) => {
    await runCommand(['tar', '-cJf', archive, '-C', directory, ...files, ...extra]);

    const bytes = await readFile(archive);

    const archiveHash = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');

    return archiveHash;
  };

  const archiveHash = await pack();

  const binaryHash = new Bun.CryptoHasher('sha256').update('bin/hermes').digest('hex');

  const readBinaryPath = async () => {
    const entries = await readdir(directory);

    const folder = entries.find((entry) => entry.startsWith('runtime-'));

    if (folder === undefined) {
      throw new Error('Expected a private runtime directory');
    }

    return resolve(directory, folder, 'bin/hermes');
  };

  return { archive, directory, archiveHash, binaryHash, pack, readBinaryPath };
}

test('it prepares only the pinned executable from the verified V1 archive', async () => {
  const ctx = await setupTest();

  await prepareHermes(ctx.archive, ctx.directory, ctx.archiveHash, ctx.binaryHash);

  const binary = await ctx.readBinaryPath();
  const content = await readFile(binary, 'utf8');

  expect(content).toBe('bin/hermes');
  expect(binary).not.toBe(resolve(ctx.directory, 'bin/hermes'));
});

test('it refuses an absent pin or changed V1 executable', async () => {
  const ctx = await setupTest();

  await expect(
    prepareHermes(ctx.archive, ctx.directory, undefined, ctx.binaryHash),
  ).rejects.toThrow('pins required');

  await expect(
    prepareHermes(ctx.archive, ctx.directory, ctx.archiveHash, undefined),
  ).rejects.toThrow('pins required');

  await expect(
    prepareHermes(ctx.archive, ctx.directory, ctx.archiveHash, 'a'.repeat(64)),
  ).rejects.toThrow('executable checksum');
});

test('it checks the V1 archive hash before extraction', async () => {
  const ctx = await setupTest();

  await writeFile(ctx.archive, 'damaged');

  const before = await readdir(ctx.directory);

  await expect(
    prepareHermes(ctx.archive, ctx.directory, ctx.archiveHash, ctx.binaryHash),
  ).rejects.toThrow('archive checksum');

  const after = await readdir(ctx.directory);

  expect(after).toIncludeSameMembers(before);
});

test.each([
  [
    'directory',
    'archive entries',
    async (directory: string) => {
      const path = resolve(directory, 'THIRD_PARTY_NOTICES');

      await rm(path);
      await mkdir(path);
    },
  ],
  [
    'hard link',
    'distribution file',
    async (directory: string) => {
      const path = resolve(directory, 'BUILDINFO');

      await rm(path);
      await link(resolve(directory, 'LICENSE'), path);
    },
  ],
  [
    'symlink',
    'distribution file',
    async (directory: string) => {
      const path = resolve(directory, 'BUILDINFO');

      await rm(path);
      await symlink('LICENSE', path);
    },
  ],
  [
    'empty',
    'distribution file',
    (directory: string) => writeFile(resolve(directory, 'LICENSE'), ''),
  ],
] as const)(
  'it rejects a V1 distribution when a required document is invalid (%s)',
  async (_invalid, message, damage) => {
    const ctx = await setupTest();

    await damage(ctx.directory);

    const archiveHash = await ctx.pack();
    const before = await readdir(ctx.directory);

    await expect(
      prepareHermes(ctx.archive, ctx.directory, archiveHash, ctx.binaryHash),
    ).rejects.toThrow(message);

    const after = await readdir(ctx.directory);

    expect(after).toIncludeSameMembers(before);
  },
);

test('it refuses a V1 archive with a different release name', async () => {
  const ctx = await setupTest();

  const path = resolve(ctx.directory, 'other.tar.xz');

  await rename(ctx.archive, path);

  await expect(prepareHermes(path, ctx.directory, ctx.archiveHash, ctx.binaryHash)).rejects.toThrow(
    'archive name',
  );
});

test.each(['LICENSE', 'extra'])('it refuses an additional archive entry %s', async (entry) => {
  const ctx = await setupTest();

  await writeFile(resolve(ctx.directory, 'extra'), 'extra');

  const archiveHash = await ctx.pack([entry]);

  await expect(
    prepareHermes(ctx.archive, ctx.directory, archiveHash, ctx.binaryHash),
  ).rejects.toThrow('archive entries');
});

test('it rejects an unrelated archive against the reviewed V1 release pin', async () => {
  const ctx = await setupTest();

  const rules = resolve(ctx.directory, 'rules.js');
  const fixtures = resolve(ctx.directory, 'fixtures.js');

  await expect(runHermes('hermes-v1', ctx.archive, rules, fixtures)).rejects.toThrow(
    'archive checksum',
  );
});

test.each(['--version', 'program.js'])(
  'it checks the prepared runtime again before %s',
  async (argument) => {
    const ctx = await setupTest();
    const run = await prepareHermes(ctx.archive, ctx.directory, ctx.archiveHash, ctx.binaryHash);
    const binary = await ctx.readBinaryPath();

    await writeFile(binary, 'changed');

    await expect(run([argument])).rejects.toThrow('executable checksum');
  },
);
