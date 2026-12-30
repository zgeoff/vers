import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { createIsomorphicFn } from '@tanstack/react-start';
import { accountsContract } from '@vers/accounts-contract';
import { buildProxyServiceLink } from '../build-proxy-service-link';
import { buildServiceLink } from '../build-service-link';
import type { ServiceLinkContext } from '../types';

export const accountsClient: RouterContractClient<typeof accountsContract, ServiceLinkContext> =
  createORPCClient(
    createIsomorphicFn()
      .server(() => buildServiceLink('accounts', accountsContract))
      .client(() => buildProxyServiceLink('accounts'))(),
  );
