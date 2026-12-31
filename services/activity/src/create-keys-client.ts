import { createORPCClient } from '@orpc/client';
import { buildRPCLink } from '@vers/contract-base';
import { createServiceToken } from '@vers/service-auth';
import { makeTracingInterceptor, sendLinkRequest } from '@vers/service-utils/orpc';
import type { CryptoKey } from 'jose';
import type { KeysClient } from './types';

interface CreateKeysClientDeps {
  readonly keysServiceURL: string;
  readonly privateKey: CryptoKey;
}

export function createKeysClient(deps: Readonly<CreateKeysClientDeps>): KeysClient {
  return createORPCClient(
    buildRPCLink({
      transportInterceptors: [makeTracingInterceptor()],
      fetch: sendLinkRequest,
      headers: async () => {
        const token = await createServiceToken({
          audience: 'keys',
          issuer: 'service-activity',
          privateKey: deps.privateKey,
        });

        return { authorization: `Bearer ${token}` };
      },
      origin: deps.keysServiceURL,
      url: '/rpc',
    }),
  );
}
