import { link, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isRules } from '@vers/device';
import type { LoadedRules, RulesFiles } from '@vers/device';

// Keeps each file under its hash, and reads one that isn't here yet through readSource.
export function createDiskRulesFiles(
  directory: string,
  importRules: (source: string) => Promise<unknown>,
  readSource: (hash: string) => Promise<string | null>,
): RulesFiles {
  const mapping = (number: number) => join(directory, `${number}.sha256`);

  const load = async (number: number): Promise<LoadedRules> => {
    if (!Number.isSafeInteger(number) || number < 1) {
      return { kind: 'not-here' };
    }

    try {
      const hash = await readFile(mapping(number), 'utf8');

      return await readFileRules(directory, hash, importRules);
    } catch {
      return { kind: 'not-here' };
    }
  };

  return {
    load,
    async prepare(version) {
      const number = version.number;
      const hash = version.fileHash;

      if (!Number.isSafeInteger(number) || number < 1) {
        return { kind: 'not-available' };
      }

      try {
        await writeMissing(directory, hash, readSource);

        const result = await readFileRules(directory, hash, importRules);

        if (result.kind !== 'loaded') {
          return { kind: 'not-available' };
        }

        // Publish a complete mapping once, even when two preparations race.
        const temp = await mkdtemp(join(directory, '.prepare-'));

        try {
          const path = join(temp, 'hash');

          await writeFile(path, hash);

          try {
            await link(path, mapping(number));
          } catch (error) {
            if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
              throw error;
            }

            if ((await readFile(mapping(number), 'utf8')) !== hash) {
              return { kind: 'not-available' };
            }
          }
        } finally {
          await rm(temp, { recursive: true, force: true });
        }

        return { kind: 'ready' };
      } catch {
        return { kind: 'not-available' };
      }
    },
  };
}

const HASH = /^[a-f0-9]{64}$/u;

async function readFileRules(
  directory: string,
  hash: string,
  importRules: (source: string) => Promise<unknown>,
): Promise<LoadedRules> {
  if (!HASH.test(hash)) {
    return { kind: 'not-here' };
  }

  const bytes = await readFile(join(directory, `${hash}.js`));

  if (buildHash(bytes) !== hash) {
    return { kind: 'not-here' };
  }

  const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);

  const rules = await importRules(source);

  return isRules(rules) ? { kind: 'loaded', rules } : { kind: 'not-here' };
}

function buildHash(bytes: Uint8Array) {
  return new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
}

// A stop in the middle leaves no half of a file under the hash, because the rename comes last.
async function writeMissing(
  directory: string,
  hash: string,
  readSource: (hash: string) => Promise<string | null>,
) {
  const path = join(directory, `${hash}.js`);

  if (!HASH.test(hash)) {
    return;
  }

  const isWhole = await probeWhole(path, hash);

  if (isWhole) {
    return;
  }

  const source = await readSource(hash);

  if (source === null || buildHash(new TextEncoder().encode(source)) !== hash) {
    return;
  }

  const temp = await mkdtemp(join(directory, '.download-'));

  try {
    const part = join(temp, 'rules.js');

    await writeFile(part, source);
    await rename(part, path);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

async function probeWhole(path: string, hash: string) {
  const file = Bun.file(path);

  const isHere = await file.exists();

  if (!isHere) {
    return false;
  }

  const bytes = await file.bytes();

  return buildHash(bytes) === hash;
}
