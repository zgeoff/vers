import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { sessionContract } from '@vers/accounts-contract';
import { buildRPCLink } from '@vers/contract-base';
import { makeIsRetryable, makeTracingInterceptor } from '@vers/service-utils/orpc';
import { createEdgeServiceToken } from '../create-edge-service-token';
import { makeBoundedFetch } from '../make-bounded-fetch';
import { SERVICE_URLS } from '../service-urls';

interface SessionExistenceClientContext {
  readonly actingUserID: string;
}

const boundedFetch = makeBoundedFetch({
  isRetryable: makeIsRetryable(sessionContract),
  service: 'session',
});

// a bare link on purpose: the isomorphic session client's server link derives an omitted acting
// user from the same routine this check runs inside, so calling through it would recurse without
// bound
export const sessionExistenceClient: RouterContractClient<
  typeof sessionContract,
  SessionExistenceClientContext
> = createORPCClient(
  buildRPCLink<SessionExistenceClientContext>({
    transportInterceptors: [makeTracingInterceptor()],
    fetch: boundedFetch,
    headers: async (options) => ({
      authorization: `Bearer ${await createEdgeServiceToken({
        actingUserID: options.context.actingUserID,
        audience: 'session',
      })}`,
    }),
    origin: SERVICE_URLS.session,
    url: '/rpc',
  }),
);
