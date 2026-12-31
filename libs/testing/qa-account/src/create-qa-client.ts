import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { QAContract } from '@vers/accounts-contract';
import type { activityContract } from '@vers/contract-activity';
import { buildRPCLink } from '@vers/contract-base';
import { sendLinkRequest } from '@vers/service-utils/orpc';

interface CreateQAClientOptions {
  readonly origin: string;
  readonly token: string;
}

type QAClient = RouterContractClient<
  Pick<typeof activityContract, 'createQAAccount'> & { readonly qa: QAContract }
>;

export function createQAClient(options: Readonly<CreateQAClientOptions>): QAClient {
  return createORPCClient(
    buildRPCLink({
      fetch: sendLinkRequest,
      headers: { authorization: `Bearer ${options.token}` },
      origin: new URL(options.origin).origin,
      url: '/api/qa',
    }),
  );
}
