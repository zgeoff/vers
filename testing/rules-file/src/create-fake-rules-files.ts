import type { LoadedRules, RulesFiles } from '@vers/device';
import { readRules } from './read-rules';

export function createFakeRulesFiles(files: ReadonlyMap<string, string>): RulesFiles {
  const versions = new Map<number, string>();

  const read = async (hash: string): Promise<LoadedRules> => {
    const source = files.get(hash);

    if (
      source === undefined ||
      new Bun.CryptoHasher('sha256').update(source).digest('hex') !== hash
    ) {
      return { kind: 'not-here' };
    }

    try {
      return { kind: 'loaded', rules: await readRules(source) };
    } catch {
      return { kind: 'not-here' };
    }
  };

  return {
    async prepare(version) {
      const number = version.number;
      const hash = version.fileHash;

      if (!Number.isSafeInteger(number) || number < 1) {
        return { kind: 'not-available' };
      }

      const loaded = await read(hash);

      if (loaded.kind !== 'loaded') {
        return { kind: 'not-available' };
      }

      if (versions.has(number) && versions.get(number) !== hash) {
        return { kind: 'not-available' };
      }

      versions.set(number, hash);

      return { kind: 'ready' };
    },
    load(number): Promise<LoadedRules> {
      const hash = versions.get(number);

      return hash === undefined ? Promise.resolve({ kind: 'not-here' }) : read(hash);
    },
  };
}
