import type { Stated } from '@vers/chain';
import { LOWEST_APP_NUMBER } from '../../constants';
import { runChain } from '../../run-chain';
import type { FileResults, Rules, SharedChain } from '../../types';

export function playChains(rules: Rules, inputs: ReadonlyArray<SharedChain>): FileResults {
  const lastStates: Record<string, Stated> = {};

  const chains = inputs.map((input) => {
    const answer = runChain(rules, input);

    lastStates[input.name] = answer.last;

    return { input, result: answer.result };
  });

  return {
    shape: rules.createCore().shape,
    lowestAppNumber: LOWEST_APP_NUMBER,
    chains,
    lastStates,
  };
}
