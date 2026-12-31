import type { ClientContext, InferClientContext, NestedClient } from '@orpc/client';
import { createORPCClient } from '@orpc/client';
import { buildRPCLink } from '@vers/contract-base';
import type { ServiceName } from '@vers/service-auth';
import { createTestAccessToken } from './create-test-access-token';
import { resolveServiceURL } from './resolve-service-url';

export async function createAuthedServiceClient<TClient extends NestedClient<ClientContext>>(
  service: ServiceName,
  userID: string,
): Promise<TClient> {
  const token = await createTestAccessToken(userID);

  const link = buildRPCLink<InferClientContext<TClient>>({
    fetch,
    headers: { authorization: `Bearer ${token}` },
    origin: resolveServiceURL(service),
    url: '/rpc',
  });

  return createORPCClient<TClient>(link);
}
