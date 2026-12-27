import { chmod, copyFile, lstat, mkdtemp, rm, unlink } from 'node:fs/promises';
import { basename, dirname, resolve } from 'node:path';
import { runCommand } from './run-command';

export async function prepareHermes(
  archive: string,
  directory: string,
  archiveHash: string | undefined,
  binaryHash: string | undefined,
) {
  if (
    archiveHash === undefined ||
    binaryHash === undefined ||
    !/^[a-f0-9]{64}$/u.test(archiveHash) ||
    !/^[a-f0-9]{64}$/u.test(binaryHash)
  ) {
    throw new Error('Hermes V1 archive and executable SHA-256 pins required');
  }

  if (basename(archive) !== 'hermes-v260318099.0.9-linux-x64.tar.xz') {
    throw new Error('Unexpected Hermes V1 archive name');
  }

  const target = await mkdtemp(resolve(directory, 'runtime-'));

  try {
    return await extractHermes(archive, target, archiveHash, binaryHash);
  } catch (error) {
    await rm(target, { recursive: true, force: true });

    throw error;
  }
}

async function extractHermes(
  archive: string,
  target: string,
  archiveHash: string,
  binaryHash: string,
) {
  const snapshot = resolve(target, 'archive.tar.xz');

  await copyFile(archive, snapshot);

  if ((await hashFile(snapshot)) !== archiveHash) {
    throw new Error('Unexpected Hermes V1 archive checksum');
  }

  const files = ['bin/hermes', 'LICENSE', 'THIRD_PARTY_NOTICES', 'BUILDINFO'];

  const listing = await runCommand(['tar', '-tJf', snapshot]);

  const entries = listing.replace(/\n$/u, '').split('\n');

  if (entries.length !== files.length || !files.every((file) => entries.includes(file))) {
    throw new Error('Unexpected Hermes V1 archive entries');
  }

  await runCommand(['tar', '-xJf', snapshot, '-C', target, ...files]);
  await unlink(snapshot);

  for (const name of files) {
    const stat = await lstat(resolve(target, name));

    if (!stat.isFile() || stat.nlink !== 1 || stat.size === 0) {
      throw new Error(`Invalid Hermes V1 distribution file: ${name}`);
    }
  }

  const binary = resolve(target, 'bin/hermes');

  if ((await hashFile(binary)) !== binaryHash) {
    throw new Error('Unexpected Hermes V1 executable checksum');
  }

  await chmod(binary, 0o700);

  return createLauncher(binary, binaryHash);
}

export async function prepareLegacyHermes(runtime: string, expected: string) {
  const binary = resolve(runtime);

  if ((await hashFile(binary)) !== expected) {
    throw new Error('Unexpected Hermes 0.13.0 executable checksum');
  }

  if (basename(binary) === 'hermesc') {
    throw new Error('Expected the Hermes runtime CLI');
  }

  const archive = process.env['HERMES_013_ARCHIVE'] ?? resolve(dirname(binary), '../old.tar.gz');

  const checksum = await Bun.file(resolve(import.meta.dir, '../../hermes-013.sha256')).text();

  if ((await hashFile(archive)) !== checksum.split(' ')[0]) {
    throw new Error('Unexpected Hermes 0.13.0 archive checksum');
  }

  return createLauncher(binary, expected);
}

async function hashFile(path: string) {
  const bytes = await Bun.file(path).arrayBuffer();

  return new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
}

function createLauncher(binary: string, expected: string) {
  return async (args: Array<string>) => {
    if ((await hashFile(binary)) !== expected) {
      throw new Error('Unexpected Hermes executable checksum');
    }

    return runCommand([binary, ...args]);
  };
}
