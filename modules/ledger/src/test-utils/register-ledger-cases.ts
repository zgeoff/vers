import type { Json } from '@vers/canonical-json';
import { writeYes } from '@vers/ledger-contract';
import type { decideBatch as decide } from '../decisions/decide-batch';
import type { Context, State } from '../decisions/types';
import type { LedgerTransaction } from '../types';
import { buildMockContext } from './build-mock-context';
import { registerAccounts } from './register-accounts';
import { registerBatches } from './register-batches';
import { registerCounts } from './register-counts';
import { registerCrafts } from './register-crafts';
import { registerGear } from './register-gear';
import { registerHolds } from './register-holds';
import { registerLimits } from './register-limits';
import { registerSales } from './register-sales';

interface Input {
  nowMs: number;
  expiresAtMs: number;
  start: State;
}

interface Auth {
  by?: Array<string>;
  key?: string;
  untilMs?: number;
}

export interface Checks extends Suite {
  test: {
    (name: string, run: () => void): void;
    each: <T>(values: Array<T>) => (name: string, run: (value: T) => void) => void;
  };

  setupTest: () => (
    input: Input,
    moves: ReadonlyArray<Json>,
    options?: Partial<Context>,
    auth?: Auth,
  ) => ReturnType<typeof decide>;
}

interface Suite {
  expect: {
    (value: unknown): { toStrictEqual: (expected: unknown) => void; toBeNull: () => void };
    any: (kind: ArrayConstructor | StringConstructor) => unknown;
  };
  decideBatch: typeof decide;
  readGear: (
    state: State,
    id: string,
    after: string | null,
  ) => ReturnType<LedgerTransaction['listGear']>;
  readRight: (state: State, id: string, item: string) => ReturnType<LedgerTransaction['readRight']>;
}

export function registerLedgerCases(suite: Suite) {
  const cases: Array<{ name: string; run: () => void }> = [];

  const test = (name: string, run: () => void) => {
    cases.push({ name, run });
  };

  test.each =
    <T>(values: Array<T>) =>
    (name: string, run: (value: T) => void) => {
      for (const value of values) {
        test(name.replace(/%[js]/u, JSON.stringify(value)), () => {
          run(value);
        });
      }
    };

  const decideBatch = suite.decideBatch;

  const setupTest = () => {
    const context = buildMockContext();

    const submit = (
      input: Input,
      moves: ReadonlyArray<Json>,
      options: Partial<Context> = {},
      auth: Auth = {},
    ) => {
      const key = auth.key ?? 'one';
      const untilMs = auth.untilMs ?? input.expiresAtMs;
      const consents = (auth.by ?? ['ada', 'bo']).map((id) => ({ by: id, signature: id, untilMs }));

      const accounts = consents.map((yes) => ({
        avatarID: yes.by,
        accountID: `${yes.by}-account`,
      }));

      const signatures = consents.map((yes) => ({
        signature: yes.signature,
        text: writeYes({
          accountID: `${yes.by}-account`,
          by: yes.by,
          untilMs,
          feature: 'market',
          moves,
          key,
        }),
      }));

      return decideBatch(
        input.start,
        { ...context, nowMs: input.nowMs, accounts, signatures, ...options },
        { key, moves, consents },
      );
    };

    return submit;
  };

  const checks = { ...suite, test, setupTest };

  registerSales(checks);
  registerHolds(checks);
  registerGear(checks);
  registerCounts(checks);
  registerCrafts(checks);
  registerLimits(checks);
  registerBatches(checks);
  registerAccounts(checks);

  return cases;
}
