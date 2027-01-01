import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { Unknown } from '@vers/caller';
import { createServiceLink, readAnswer } from '@vers/caller/service-client';
import type { ServiceClientOptions } from '@vers/caller/service-client';
import { contract } from '@vers/game-contract';
import type { TestAccounts } from '@vers/play/contract';

const peer = { to: 'game', timeoutMs: 5000 } as const;

// a call with no reply may still have changed the account
export interface TestAccountsClient {
  readonly createAvatar: (
    input: Parameters<TestAccounts['createAvatar']>[0],
  ) => Promise<Awaited<ReturnType<TestAccounts['createAvatar']>> | Unknown>;
  readonly reset: (
    input: Parameters<TestAccounts['reset']>[0],
  ) => Promise<Awaited<ReturnType<TestAccounts['reset']>> | Unknown>;
}

export function createTestAccountsClient(options: ServiceClientOptions): TestAccountsClient {
  const link = createServiceLink(contract.services, peer, options);
  const client: RouterContractClient<typeof contract.services> = createORPCClient(link);

  return {
    createAvatar: (input) => readAnswer(client.createTestAvatar(input)),
    reset: (input) => readAnswer(client.resetTestAccount(input)),
  };
}
