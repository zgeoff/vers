import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { AccountsContract, QAContract } from '@vers/accounts-contract';
import { signServiceToken } from '@vers/caller';
import type { ActingPlayer } from '@vers/caller';
import { buildRPCLink } from '@vers/contract-base';

interface TestCaller {
  readonly from: 'game' | 'web';
  readonly player?: ActingPlayer | undefined;
  readonly privateKey: string;
}

interface TestTarget {
  readonly origin: string;
  readonly readNowMs: () => number;
  readonly sendRequest: (request: Request) => Promise<Response>;
}

type AccountsClient = RouterContractClient<AccountsContract & { readonly qa: QAContract }>;

export function createTestClient(target: TestTarget, caller: TestCaller): AccountsClient {
  return createORPCClient(
    buildRPCLink({
      origin: target.origin,
      url: '/services',
      headers: async () => {
        const token = await signServiceToken({
          from: caller.from,
          to: 'accounts',
          nowMs: target.readNowMs(),
          player: caller.player,
          privateKey: caller.privateKey,
        });

        return { authorization: `Bearer ${token}` };
      },
      fetch: (url, init) => target.sendRequest(new Request(url, init)),
    }),
  );
}
