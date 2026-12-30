import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { AccountsContract } from '@vers/accounts-contract';
import { accountsContract } from '@vers/accounts-contract';
import { buildRPCLink } from '@vers/contract-base';
import { makeIsRetryable, makeTracingInterceptor } from '@vers/service-utils/orpc';
import { createEdgeServiceToken } from '../create-edge-service-token';
import { makeBoundedFetch } from '../make-bounded-fetch';
import { SERVICE_URLS } from '../service-urls';

const boundedFetch = makeBoundedFetch({
  isRetryable: makeIsRetryable(accountsContract),
  service: 'accounts',
});

// a bare link on purpose: a token derived from the cookie would run the very refresh this client
// performs, recursing without bound
const accountsClient: RouterContractClient<AccountsContract> = createORPCClient(
  buildRPCLink({
    transportInterceptors: [makeTracingInterceptor()],
    fetch: boundedFetch,
    headers: async () => ({
      authorization: `Bearer ${await createEdgeServiceToken({ actingUserID: null, audience: 'accounts' })}`,
    }),
    origin: SERVICE_URLS.accounts,
    url: '/rpc',
  }),
);

export const sessionRefreshClient = accountsClient.session;
