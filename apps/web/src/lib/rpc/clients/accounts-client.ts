import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { accountsContract } from '@vers/accounts-contract';
import { startSignInLink } from '../../../start-sign-in-link';
import { readActingPlayer } from '../read-acting-player';
import type { ServiceLinkContext } from '../types';

export const accountsClient: RouterContractClient<typeof accountsContract, ServiceLinkContext> =
  createORPCClient(startSignInLink(readActingPlayer));
