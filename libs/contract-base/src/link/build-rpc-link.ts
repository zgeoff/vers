import type { ClientContext } from '@orpc/client';
import { COMMON_ERROR_STATUSES, MalformedResponseError, ORPCError, onError } from '@orpc/client';
import type { RPCLinkOptions } from '@orpc/client/fetch';
import { RPCLink } from '@orpc/client/fetch';
import { makeAnswerCheckInterceptor } from './make-answer-check-interceptor';
import { makeLinkFetch } from './make-link-fetch';
import type { LinkFetch } from './types';

type RPCLinkConfig<T extends ClientContext> = Omit<RPCLinkOptions<T>, 'fetch' | 'interceptors'> & {
  readonly fetch: LinkFetch<T>;
};

export function buildRPCLink<T extends ClientContext>(
  options: Readonly<RPCLinkConfig<T>>,
): RPCLink<T> {
  return new RPCLink<T>({
    ...options,
    fetch: makeLinkFetch(options.fetch),
    interceptors: [
      onError((thrown) => {
        throw toStatusNamedError(thrown);
      }),
    ],

    // outermost, so a caller's retry interceptor sees the raw answer and never resends one that
    // this check refuses
    transportInterceptors: [
      makeAnswerCheckInterceptor<T>(),
      ...(options.transportInterceptors ?? []),
    ],
  });
}

// a refusal that carries no oRPC body, such as a rate limiter's plain 429, becomes the oRPC error
// its status names, so a caller sees that the server answered
function toStatusNamedError(error: unknown): unknown {
  if (!(error instanceof MalformedResponseError)) {
    return error;
  }

  const status = error.response.status;

  if (status >= 200 && status < 400) {
    return error;
  }

  const named = Object.entries(COMMON_ERROR_STATUSES).find(([, known]) => known === status);

  return new ORPCError(named?.[0] ?? 'MALFORMED_ORPC_ERROR_RESPONSE', {
    cause: error,
    data: error.response,
  });
}
