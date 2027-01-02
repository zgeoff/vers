import type { ServiceClientOptions } from '@vers/caller/service-client';
import { systemClock } from '@zgeoff/std';
import { serviceDispatcher } from './lib/rpc/service-dispatcher';
import type { ServiceFetchInit } from './lib/rpc/types';

interface ServiceCallParts {
  readonly readTrace: ServiceClientOptions['readTrace'];
  readonly sendRequest: (request: Request, init: ServiceFetchInit) => Promise<Response>;
}

export function buildServiceCallOptions(
  address: string,
  signingKey: string,
  parts: ServiceCallParts,
): ServiceClientOptions {
  return {
    from: 'web',
    origin: new URL(address).origin,
    privateKey: signingKey,
    clock: systemClock,
    send: (request, timeoutMs) =>
      parts.sendRequest(request, {
        dispatcher: serviceDispatcher,

        // the body can hold a password, and a followed redirect would send it to another address
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      }),
    readTrace: parts.readTrace,
  };
}
