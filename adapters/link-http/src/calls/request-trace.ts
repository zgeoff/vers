import { AsyncLocalStorage } from 'node:async_hooks';
import type { TraceContext } from '@vers/trace';

export const requestTrace = new AsyncLocalStorage<TraceContext>();
