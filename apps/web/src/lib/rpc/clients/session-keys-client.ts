import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { AccountsContract } from '@vers/accounts-contract';
import { startSignInLink } from '../../../start-sign-in-link';

// an anonymous link: the key set is read while no acting user is established yet, and the
// isomorphic accounts client would derive one from the very session this read verifies
const accountsClient: RouterContractClient<AccountsContract> = createORPCClient(
  startSignInLink(() => null),
);

export const sessionKeysClient = accountsClient.session;
