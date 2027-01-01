import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { AccountsContract } from '@vers/accounts-contract';
import { startSignInLink } from '../../../start-sign-in-link';

// an anonymous link on purpose: a token derived from the cookie would run the very refresh this
// client performs, recursing without bound
const accountsClient: RouterContractClient<AccountsContract> = createORPCClient(
  startSignInLink(() => null),
);

export const sessionRefreshClient = accountsClient.session;
