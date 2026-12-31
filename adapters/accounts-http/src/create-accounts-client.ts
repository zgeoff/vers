import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { servicesContract } from '@vers/accounts-contract';
import { createServiceLink, readAnswer } from '@vers/caller/service-client';
import type { ServiceClientOptions } from '@vers/caller/service-client';
import type { Sessions } from '@vers/play/contract';

const peer = { to: 'accounts', timeoutMs: 5000 } as const;

export function createAccountsClient(options: ServiceClientOptions): Sessions {
  const link = createServiceLink(servicesContract, peer, options);
  const client: RouterContractClient<typeof servicesContract> = createORPCClient(link);

  return { readSession: (session) => readAnswer(client.readSession(session)) };
}
