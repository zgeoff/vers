import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { QAContract } from '@vers/accounts-contract';
import { startSignInLink } from '../../../start-sign-in-link';

const accountsClient: RouterContractClient<{ readonly qa: QAContract }> = createORPCClient(
  startSignInLink(() => null),
);

export const qaAccountsClient = accountsClient.qa;
