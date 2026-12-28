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

export function createFeatureMemory() {
  const slots = new Map<string, ReturnType<typeof createSlot>>();

  return (hostID: string, avatarID: string, feature: string) => {
    const key = JSON.stringify([hostID, avatarID, feature]);
    let slot = slots.get(key);

    if (!slot) {
      slot = createSlot();

      slots.set(key, slot);
    }

    return slot;
  };
}

interface Host {
  readonly retained?: ReturnType<typeof createFeatureMemory>;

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

type Screen = Omit<Host, 'retained'> & {
  readonly slot: (feature: string) => ReturnType<typeof createSlot>;
};

const ScreenContext = createContext<Screen | null>(null);

interface ScreenProps {
  value: Host;
  children: ReactNode;
}

export function ScreenProvider(props: ScreenProps) {
  const key = JSON.stringify([props.value.hostID, props.value.avatarID]);
  const local = useMemo(() => createFeatureMemory(), []);

  const value = useMemo(() => {
    const { retained = local, ...host } = props.value;

    return {
      ...host,
      get connected() {
        return props.value.connected;
      },
      slot: (feature: string) => retained(host.hostID, host.avatarID, feature),
    };
  }, [props.value, local]);

  return createElement(ScreenContext.Provider, { key, value }, props.children);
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

function createSlot() {
  let value: unknown;
  let owner: symbol | undefined;

  return {
    get value() {
      return value;
    },
    get owner() {
      return owner;
    },
    write(next: unknown) {
      value = next;
    },
    claim(token: symbol, expected: unknown) {
      if (owner || value !== expected) {
        return false;
      }

      owner = token;

      return true;
    },
    release(token: symbol) {
      if (owner === token) {
        owner = undefined;
      }
    },
  };
}
