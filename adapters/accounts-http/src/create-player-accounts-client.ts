import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { servicesContract } from '@vers/accounts-contract';
import { createServiceLink, readAnswer } from '@vers/caller/service-client';
import type { ServiceClientOptions } from '@vers/caller/service-client';

type Client = RouterContractClient<typeof servicesContract>;

const peer = { to: 'accounts', timeoutMs: 5000 } as const;

export function createPlayerAccountsClient(options: ServiceClientOptions) {
  const link = createServiceLink(servicesContract, peer, options);
  const client: Client = createORPCClient(link);

  return {
    readToken: (input: Parameters<Client['readToken']>[0]) => readAnswer(client.readToken(input)),
    signYes: (input: Parameters<Client['signYes']>[0]) => readAnswer(client.signYes(input)),
    createAppCode: (input: Parameters<Client['createAppCode']>[0]) =>
      readAnswer(client.createAppCode(input)),
    swapAppCode: (input: Parameters<Client['swapAppCode']>[0]) =>
      readAnswer(client.swapAppCode(input)),
    endAppSession: (input: Parameters<Client['endAppSession']>[0]) =>
      readAnswer(client.endAppSession(input)),
  };
}
