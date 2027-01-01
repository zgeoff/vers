import type { ServiceClientOptions } from '@vers/caller/service-client';
import { findSpanTraceContext, findTraceContext } from '@vers/service-utils';
import { systemClock } from '@zgeoff/std';
import { serviceDispatcher } from './lib/rpc/service-dispatcher';
import type { ServiceFetchInit } from './lib/rpc/types';

type SendRequest = (request: Request, init: ServiceFetchInit) => Promise<Response>;

export function buildServiceCallOptions(
  address: string,
  signingKey: string,
  sendRequest: SendRequest,
): ServiceClientOptions {
  return {
    from: 'web',
    origin: new URL(address).origin,
    privateKey: signingKey,
    clock: systemClock,
    send: (request, timeoutMs) =>
      sendRequest(request, {
        dispatcher: serviceDispatcher,
        signal: AbortSignal.timeout(timeoutMs),
      }),
    readTrace: () => findSpanTraceContext() ?? findTraceContext(),
  };
}
