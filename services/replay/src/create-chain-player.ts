import { isContentDocument, isWearFact, runChain } from '@vers/rules/contract';
import invariant from 'tiny-invariant';
import { readReplayRules } from './read-replay-rules';
import type { ReplayCalls } from './types';

export function createChainPlayer(
  importRules: (source: string) => Promise<unknown>,
): ReplayCalls['playChains'] {
  return async (file, chains) => {
    try {
      const rules = await readReplayRules(file, importRules);

      for (const chain of chains) {
        const input = chain.input;
        const content = input.content;

        invariant(isContentDocument(content));

        const facts = input.facts.map((fact) => {
          invariant(fact.kind !== 'wear' || isWearFact(fact));

          return fact;
        });

        const actual = runChain(rules, { ...input, content, facts });

        if (JSON.stringify(actual.result) !== JSON.stringify(chain.result)) {
          return { kind: 'differs', chain: input.name };
        }
      }

      return { kind: 'match' };
    } catch (error) {
      console.error('Rules crashed on the shared chains', error);

      return { kind: 'stopped' };
    }
  };
}
