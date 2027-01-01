import type { TraceContext } from '@vers/trace';
import type { startPlayerAccounts } from './start-player-accounts';

export interface TraceScope {
  // the trace of the span that is open
  readonly findSpanTrace: () => TraceContext | undefined;
  readonly withTrace: <T>(trace: TraceContext, scope: () => T) => T;
}

export type PlayerAccounts = ReturnType<typeof startPlayerAccounts>;
