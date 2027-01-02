import type {
  AnyContractProcedure,
  InferContractRouterInputs,
  InferContractRouterOutputs,
} from '@orpc/contract';
import { featureAnswerSchema } from '@vers/feature-contract';
import type { FeatureCall } from '@vers/feature-contract';
import type { Consent } from '@vers/ledger-contract';
import { createContext, useContext, useMemo } from 'react';
import { z } from 'zod';

interface Screen {
  readonly avatarID: string;
  readonly connected: boolean;
  readonly call: (request: FeatureCall) => Promise<unknown>;
  readonly askForNews: () => void;
  readonly payWithYes: <Answer extends { readonly kind: string }>(
    call: (yes: Consent | null) => Promise<Answer>,
  ) => Promise<Exclude<Answer, { readonly kind: 'needs-yes' }> | { readonly kind: 'cancelled' }>;
}

export const ScreenContext = createContext<Screen | null>(null);

export function useScreen(): Screen {
  const screen = useContext(ScreenContext);

  if (!screen) {
    throw new Error('Mount the screen inside ScreenContext');
  }

  return screen;
}

type Contract = Record<string, AnyContractProcedure>;

type FeatureClient<C extends Contract> = {
  readonly [K in keyof C]: (
    input: InferContractRouterInputs<C[K]>,
  ) => Promise<InferContractRouterOutputs<C[K]> | { kind: 'unknown' }>;
};

export function useFeature<C extends Contract>(feature: string, contract: C): FeatureClient<C>;

export function useFeature(feature: string, contract: Contract) {
  const screen = useScreen();

  return useMemo(
    () =>
      Object.fromEntries(
        Object.entries(contract).map(([name, procedure]) => {
          const output: unknown = procedure['~orpc'].outputSchemas?.[0];

          if (!(output instanceof z.ZodType)) {
            throw new TypeError('Expected a feature output schema');
          }

          const call = async (sent: unknown) => {
            const input = z.json().parse(sent);

            if (!screen.connected) {
              return { kind: 'unknown' };
            }

            const response = await screen.call({ avatarID: screen.avatarID, feature, name, input });

            const result = featureAnswerSchema.parse(response);

            if (result.kind === 'unknown') {
              return result;
            }

            if (result.kind !== 'answered') {
              throw new Error(`Feature call refused: ${result.kind}`);
            }

            const answer: unknown = output.parse(result.answer);

            if (
              answer !== null &&
              typeof answer === 'object' &&
              'kind' in answer &&
              answer.kind !== 'needs-yes' &&
              answer.kind !== 'unknown'
            ) {
              // a call that failed shows that the page is behind, such as after play in another tab
              screen.askForNews();
            }

            return answer;
          };

          return [name, call];
        }),
      ),
    [contract, feature, screen],
  );
}
