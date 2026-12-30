import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { sessionContract } from '@vers/accounts-contract';
import { buildRPCLink } from '@vers/contract-base';
import { makeIsRetryable, makeTracingInterceptor } from '@vers/service-utils/orpc';
import { createEdgeServiceToken } from '../create-edge-service-token';
import { makeBoundedFetch } from '../make-bounded-fetch';
import { SERVICE_URLS } from '../service-urls';

const boundedFetch = makeBoundedFetch({
  isRetryable: makeIsRetryable(sessionContract),
  service: 'session',
});

// a bare, anonymous link: the key set is read while no acting user is established yet, and the
// isomorphic session client would derive one from the very session this read verifies
export const sessionKeysClient: RouterContractClient<typeof sessionContract> = createORPCClient(
  buildRPCLink({
    transportInterceptors: [makeTracingInterceptor()],
    fetch: boundedFetch,
    headers: async () => ({
      authorization: `Bearer ${await createEdgeServiceToken({
        actingUserID: null,
        audience: 'session',
      })}`,
    }),
    origin: SERVICE_URLS.session,
    url: '/rpc',
  }),
);
