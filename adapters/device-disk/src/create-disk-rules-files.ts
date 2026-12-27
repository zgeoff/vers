import { link, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isRules } from '@vers/device';
import type { LoadedRules, RulesFiles } from '@vers/device';

export function createDiskRulesFiles(
  directory: string,
  importRules: (source: string) => Promise<unknown>,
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

async function readFileRules(
  directory: string,
  hash: string,
  importRules: (source: string) => Promise<unknown>,
): Promise<LoadedRules> {
  if (!/^[a-f0-9]{64}$/u.test(hash)) {
    return { kind: 'not-here' };
  }

  const bytes = await readFile(join(directory, `${hash}.js`));

  if (new Bun.CryptoHasher('sha256').update(bytes).digest('hex') !== hash) {
    return { kind: 'not-here' };
  }

  const source = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);

  const rules = await importRules(source);

  return isRules(rules) ? { kind: 'loaded', rules } : { kind: 'not-here' };
}
