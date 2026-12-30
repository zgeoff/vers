import type { TraceContext } from '@vers/trace';
import type { CallingService, Clock } from '../types';

export interface ServiceClientOptions {
  readonly from: CallingService;
  readonly origin: string;
  readonly privateKey: string;
  readonly clock: Clock;
  readonly send: (request: Request, timeoutMs: number) => Promise<Response>;
  readonly readTrace: () => TraceContext | undefined;
}
