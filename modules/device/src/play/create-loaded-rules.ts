import type { LoadedRules, RulesFiles } from '../types';

// Play loads its rules at every turn, and a load reads the whole file, hashes it and runs it. A
// version's file never changes, so one load lasts. Each delivery prepares its version too, which costs
// the same.
export function createLoadedRules(files: RulesFiles): RulesFiles {
  const loaded = new Map<number, LoadedRules>();
  const prepared = new Map<number, string>();

  return {
    prepare: async (version) => {
      if (prepared.get(version.number) === version.fileHash) {
        return { kind: 'ready' };
      }

      const answer = await files.prepare(version);

      if (answer.kind === 'ready') {
        prepared.set(version.number, version.fileHash);
      }

      return answer;
    },
    load: async (number) => {
      const known = loaded.get(number);

      if (known) {
        return known;
      }

      const answer = await files.load(number);

      if (answer.kind === 'loaded') {
        loaded.set(number, answer);
      } else {
        prepared.delete(number);
      }

      return answer;
    },
  };
}
