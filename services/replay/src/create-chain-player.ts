import type { Replay } from '@vers/play/contract';
import { runChain } from '@vers/rules/contract';
import { readReplayRules } from './read-replay-rules';

export function createChainPlayer(
  importRules: (source: string) => Promise<unknown>,
): Replay['playChains'] {
  return async (file, chains) => {
    try {
      const rules = await readReplayRules(file, importRules);

      for (const chain of chains) {
        const input = chain.input;
        const actual = runChain(rules, input);

        if (JSON.stringify(actual.result) !== JSON.stringify(chain.result)) {
          return { kind: 'differs', chain: input.name };
        }
      }

      return { kind: 'match' };
    } catch {
      return { kind: 'stopped' };
    }
  };
}
