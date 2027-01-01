import type { TraceContext } from '@vers/trace';
import { findSpanTraceContext } from './find-span-trace-context';
import { findTraceContext } from './find-trace-context';

// the span comes first, because it is the nearer parent for a call that this work makes
export function findActiveTrace(): TraceContext | undefined {
  return findSpanTraceContext() ?? findTraceContext();
}
