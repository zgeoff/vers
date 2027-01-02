import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { QAContract } from '@vers/accounts-contract';
import { buildRPCLink } from '@vers/contract-base';
import type { contract } from '@vers/game-contract';

interface CreateQAClientOptions {
  readonly origin: string;
  readonly token: string;
}

type QAClient = RouterContractClient<
  Pick<typeof contract.services, 'createTestAvatar' | 'resetTestAccount'> & {
    readonly qa: QAContract;
  }
>;

export function createQAClient(options: Readonly<CreateQAClientOptions>): QAClient {
  return createORPCClient(
    buildRPCLink({
      fetch: (url, init) => fetch(url, init),
      headers: { authorization: `Bearer ${options.token}` },
      origin: new URL(options.origin).origin,
      url: '/api/qa',
    }),
  );
}
