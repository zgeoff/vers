import { ORPCError } from '@orpc/client';
import { MutationCache, QueryCache, QueryClient } from '@tanstack/react-query';
import { isNotFound, isRedirect } from '@tanstack/react-router';
import { readErrorStatus } from '@vers/contract-base';
import { LAST_KNOWN_QUERY_KEY_PREFIX } from '../offline/last-known-query-key-prefix';
import { NetworkFailureError } from '../offline/network-failure-error';

export function buildQueryClient(reportFault: (cause: unknown) => void): QueryClient {
  const reportUnexpectedError = (error: Error) => {
    if (!isExpectedError(error)) {
      reportFault(error);
    }
  };

  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: shouldRetryError },
    },
    mutationCache: new MutationCache({ onError: reportUnexpectedError }),
    queryCache: new QueryCache({ onError: reportUnexpectedError }),
  });

  // Query's defaults would hold an offline navigation for seconds of retries, pause it until the
  // browser reports online, and collect the fallback value after five idle minutes
  queryClient.setQueryDefaults([LAST_KNOWN_QUERY_KEY_PREFIX], {
    gcTime: Number.POSITIVE_INFINITY,
    networkMode: 'always',
    retry: false,
  });

  return queryClient;
}

function isExpectedError(error: Error): boolean {
  return (
    error instanceof ORPCError ||
    error instanceof NetworkFailureError ||
    isRedirect(error) ||
    isNotFound(error)
  );
}

function shouldRetryError(failureCount: number, error: Error): boolean {
  if (failureCount >= 2) {
    return false;
  }

  return !(error instanceof ORPCError && readErrorStatus(error) < 500);
}
