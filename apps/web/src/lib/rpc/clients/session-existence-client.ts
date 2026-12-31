import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { AccountsContract } from '@vers/accounts-contract';
import { accountsContract } from '@vers/accounts-contract';
import { buildRPCLink } from '@vers/contract-base';
import { makeIsRetryable, makeTracingInterceptor } from '@vers/service-utils/orpc';
import { createEdgeServiceToken } from '../create-edge-service-token';
import { makeBoundedFetch } from '../make-bounded-fetch';
import { SERVICE_URLS } from '../service-urls';

interface SessionExistenceClientContext {
  readonly actingUserID: string;
}

const boundedFetch = makeBoundedFetch({
  isRetryable: makeIsRetryable(accountsContract),
  service: 'accounts',
});

// a bare link on purpose: the isomorphic accounts client's server link derives an omitted acting
// user from the same routine this check runs inside, so calling through it would recurse without
// bound
const accountsClient: RouterContractClient<AccountsContract, SessionExistenceClientContext> =
  createORPCClient(
    buildRPCLink<SessionExistenceClientContext>({
      transportInterceptors: [makeTracingInterceptor()],
      fetch: boundedFetch,
      headers: async (options) => ({
        authorization: `Bearer ${await createEdgeServiceToken({
          actingUserID: options.context.actingUserID,
          audience: 'accounts',
        })}`,
      }),
      origin: SERVICE_URLS.accounts,
      url: '/rpc',
    }),
  );

export const sessionExistenceClient = accountsClient.session;
