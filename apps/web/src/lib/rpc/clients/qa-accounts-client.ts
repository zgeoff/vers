import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { QAContract } from '@vers/accounts-contract';
import { qaContract } from '@vers/accounts-contract';
import { buildRPCLink } from '@vers/contract-base';
import { makeIsRetryable, makeTracingInterceptor } from '@vers/service-utils/orpc';
import { createEdgeServiceToken } from '../create-edge-service-token';
import { makeBoundedFetch } from '../make-bounded-fetch';
import { SERVICE_URLS } from '../service-urls';

const boundedFetch = makeBoundedFetch({
  isRetryable: makeIsRetryable({ qa: qaContract }),
  service: 'accounts',
});

const accountsClient: RouterContractClient<{ readonly qa: QAContract }> = createORPCClient(
  buildRPCLink({
    transportInterceptors: [makeTracingInterceptor()],
    fetch: boundedFetch,
    headers: async () => ({
      authorization: `Bearer ${await createEdgeServiceToken({
        actingUserID: null,
        audience: 'accounts',
        scope: 'qa:seed',
      })}`,
    }),
    origin: SERVICE_URLS.accounts,
    url: '/rpc',
  }),
);

export const qaAccountsClient = accountsClient.qa;
