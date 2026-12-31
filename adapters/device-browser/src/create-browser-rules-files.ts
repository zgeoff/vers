import { isRules } from '@vers/device';
import type { LoadedRules, RulesFiles } from '@vers/device';
import { toSettledResult } from '@zgeoff/std';
import { withInstall } from './with-install';

interface BrowserRulesParts {
  // of the player's save
  readonly name: string;

  // the worker's start file imports the source from a blob, because the page's policy allows no eval
  readonly importRules: (source: string) => Promise<unknown>;
  readonly readSource: (hash: string) => Promise<string | null>;
}

// Keeps each rules file under its hash. It checks the bytes against the hash before it runs them.
export function createBrowserRulesFiles(parts: BrowserRulesParts): RulesFiles {
  const loadFile = async (hash: string): Promise<LoadedRules> => {
    const source = await withInstall(parts.name, (database) => database.get('file', hash));

    if (source === undefined) {
      return { kind: 'not-here' };
    }

    const savedHash = await readHash(source);

    if (savedHash !== hash) {
      return { kind: 'not-here' };
    }

    try {
      const rules = await parts.importRules(source);

      return isRules(rules) ? { kind: 'loaded', rules } : { kind: 'not-here' };
    } catch {
      return { kind: 'not-here' };
    }
  };

  // a full disk refuses a write, and the device plays on with the versions that it has
  const writeInstall = async (write: Parameters<typeof withInstall<unknown>>[1]) => {
    const written = await toSettledResult(withInstall(parts.name, write));

    return written.status === 'fulfilled';
  };

  return {
    load: async (number) => {
      const hash = await withInstall(parts.name, (database) => database.get('version', number));

      return hash === undefined ? { kind: 'not-here' } : loadFile(hash);
    },
    prepare: async (version) => {
      const hash = version.fileHash;

      const saved = await loadFile(hash);

      if (saved.kind !== 'loaded') {
        const source = await parts.readSource(hash);

        if (source === null || (await readHash(source)) !== hash) {
          return { kind: 'not-available' };
        }

        const isKept = await writeInstall((database) => database.put('file', source, hash));

        const loaded = isKept ? await loadFile(hash) : null;

        if (loaded?.kind !== 'loaded') {
          return { kind: 'not-available' };
        }
      }

      const isMapped = await writeInstall((database) =>
        database.put('version', hash, version.number),
      );

      return { kind: isMapped ? 'ready' : 'not-available' };
    },
  };
}

async function readHash(source: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(source));

  return new Uint8Array(digest).toHex();
}
