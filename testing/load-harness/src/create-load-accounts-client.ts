import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { accountsContract } from '@vers/accounts-contract';
import { buildRPCLink } from '@vers/contract-base';
import { createServiceToken } from '@vers/service-auth';
import type { CryptoKey } from 'jose';

interface LoadAccountsDeps {
  readonly accountsServiceURL: string;
  readonly privateKey: CryptoKey;
}

interface LoadCallContext {
  readonly actingUserID?: string;
}

// calls the accounts service as app-web does
export function createLoadAccountsClient(
  deps: Readonly<LoadAccountsDeps>,
): RouterContractClient<typeof accountsContract, LoadCallContext> {
  return createORPCClient(
    buildRPCLink<LoadCallContext>({
      fetch,
      headers: async (options) => ({
        authorization: `Bearer ${await createServiceToken({
          audience: 'accounts',
          issuer: 'app-web',
          privateKey: deps.privateKey,
          ...(options.context.actingUserID !== undefined && {
            actingUserID: options.context.actingUserID,
          }),
        })}`,
      }),
      origin: deps.accountsServiceURL,
      url: '/rpc',
    }),
  );
}
