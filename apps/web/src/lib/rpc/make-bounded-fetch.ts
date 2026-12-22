import type { ClientContext } from '@orpc/client';
import { ORPCError } from '@orpc/client';
import type { FetchLinkTransportOptions } from '@orpc/client/fetch';
import type { ServiceName } from '@vers/service-auth';
import { runBoundedAttempts } from './run-bounded-attempts';
import { serviceDispatcher } from './service-dispatcher';
import type { AttemptClock, ServiceFetchInit } from './types';

type BoundFetch = NonNullable<FetchLinkTransportOptions<ClientContext>['fetch']>;

export interface MakeBoundedFetchOptions {
  readonly clock?: AttemptClock;
  readonly isRetryable: (path: ReadonlyArray<string>) => boolean;
  readonly service: ServiceName;
}

export function makeBoundedFetch(options: Readonly<MakeBoundedFetchOptions>): BoundFetch {
  return async (url, init, _clientOptions, path) => {
    const outcome = await runBoundedAttempts(
      {
        ...(options.clock !== undefined && { clock: options.clock }),
        retryable: options.isRetryable(path),
        service: options.service,
        signal: init.signal ?? new AbortController().signal,
      },
      (signal) => {
        const requestInit: ServiceFetchInit = { ...init, dispatcher: serviceDispatcher, signal };

        return fetch(url, requestInit);
      },
    );

    if (outcome.kind === 'aborted') {
      throw outcome.cause;
    }

    if (outcome.kind === 'failed') {
      throw new ORPCError('SERVICE_UNAVAILABLE', { cause: outcome.cause });
    }

    return outcome.response;
  };
}
