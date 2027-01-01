import type { TraceContext } from '@vers/trace';

export interface TraceScope {
  // the trace of the span that is open
  readonly findSpanTrace: () => TraceContext | undefined;
  readonly withTrace: <T>(trace: TraceContext, scope: () => T) => T;
}
