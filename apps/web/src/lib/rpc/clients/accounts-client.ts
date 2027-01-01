import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { createIsomorphicFn } from '@tanstack/react-start';
import type { accountsContract } from '@vers/accounts-contract';
import { startSignInLink } from '../../../start-sign-in-link';
import { buildProxyServiceLink } from '../build-proxy-service-link';
import { readActingPlayer } from '../read-acting-player';
import type { ServiceLinkContext } from '../types';

export const accountsClient: RouterContractClient<typeof accountsContract, ServiceLinkContext> =
  createORPCClient(
    createIsomorphicFn()
      .server(() => startSignInLink(readActingPlayer))
      .client(() => buildProxyServiceLink('accounts'))(),
  );
