import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { AccountsContract } from '@vers/accounts-contract';
import { startSignInLink } from '../../../start-sign-in-link';

interface SessionExistenceClientContext {
  readonly actingUserID: string;
}

// a link of its own on purpose: the isomorphic accounts client derives an omitted acting user from
// the same routine this check runs inside, so calling through it would recurse without bound
const accountsClient: RouterContractClient<AccountsContract, SessionExistenceClientContext> =
  createORPCClient(
    startSignInLink<SessionExistenceClientContext>((context) => ({
      accountID: context.actingUserID,
      sessionID: null,
    })),
  );

export const sessionExistenceClient = accountsClient.session;
