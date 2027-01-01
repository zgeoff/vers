import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { createServiceLink } from '@vers/caller/service-client';
import type { ServiceClientOptions } from '@vers/caller/service-client';
import { contract } from '@vers/game-contract';
import type { ToolCalls } from '@vers/play/contract';

const peer = { to: 'game', timeoutMs: 5000 } as const;

export function createHoldsClient(options: ServiceClientOptions): ToolCalls['holds'] {
  const link = createServiceLink(contract.services, peer, options);
  const client: RouterContractClient<typeof contract.services> = createORPCClient(link);

  return {
    list: () => client.listHeldAvatars(),
    retry: (input) => client.retryHeldAvatars(input),
  };
}
