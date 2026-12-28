import type {
  AnyContractProcedure,
  InferContractRouterInputs,
  InferContractRouterOutputs,
} from '@orpc/contract';
import type { Consent } from '@vers/ledger-contract';
import type { ReactNode } from 'react';
import { createContext, createElement, useContext, useLayoutEffect, useMemo, useRef } from 'react';
import { z } from 'zod';

interface RequestInput {
  avatarID: string;
  feature: string;
  name: string;
  input: unknown;
}

interface Host {
  // A host keeps this across remounts and changes it on account switch.
  readonly hostID: string;
  readonly avatarID: string;
  readonly connected: boolean;
  readonly call: (request: RequestInput) => Promise<unknown>;
  readonly askForNews: () => void;
  readonly payWithYes: <Answer extends { readonly kind: string }>(
    feature: string,
    call: (yes: Consent | null) => Promise<Answer>,
  ) => Promise<Exclude<Answer, { readonly kind: 'needs-yes' }> | { readonly kind: 'cancelled' }>;
}

const ScreenContext = createContext<Host | null>(null);

interface ScreenProps {
  value: Host;
  children: ReactNode;
}

export function ScreenProvider(props: ScreenProps) {
  const key = JSON.stringify([props.value.hostID, props.value.avatarID]);

  return createElement(ScreenContext.Provider, { key, value: props.value }, props.children);
}

export function useScreen() {
  const host = useContext(ScreenContext);

  if (!host) {
    throw new Error('Mount the screen inside ScreenProvider');
  }

  return host;
}

type Contract = Record<string, AnyContractProcedure>;

type FeatureClient<C extends Contract> = {
  readonly [K in keyof C]: (
    input: InferContractRouterInputs<C[K]>,
  ) => Promise<InferContractRouterOutputs<C[K]> | { kind: 'unknown' }>;
};

const reply = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['bad-input', 'no-such-call', 'no-such-avatar']) }),
  z.strictObject({ kind: z.literal('answered'), answer: z.json() }),
  z.strictObject({ kind: z.literal('unknown') }),
]);

export function useFeature<C extends Contract>(feature: string, contract: C): FeatureClient<C>;

export function useFeature(feature: string, contract: Contract) {
  const host = useScreen();
  const mounted = useRef<symbol | null>(null);

  useLayoutEffect(() => {
    mounted.current = Symbol('screen');

    return () => {
      mounted.current = null;
    };
  }, []);

  return useMemo(
    () =>
      Object.fromEntries(
        Object.entries(contract).map(([name, procedure]) => {
          const output: unknown = procedure['~orpc'].outputSchemas?.[0];

          if (!(output instanceof z.ZodType)) {
            throw new TypeError('Expected a feature output schema');
          }

          const call = async (input: unknown) => {
            const run = mounted.current;

            if (!run || !host.connected) {
              return { kind: 'unknown' };
            }

            const response = await host.call({ avatarID: host.avatarID, feature, name, input });

            if (mounted.current !== run) {
              return { kind: 'unknown' };
            }

            const result = reply.parse(response);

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
              answer.kind === 'done'
            ) {
              host.askForNews();
            }

            return answer;
          };

          return [name, call];
        }),
      ),
    [contract, feature, host],
  );
}
