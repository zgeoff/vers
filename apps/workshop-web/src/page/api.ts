import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/fetch';
import type { ContractRouterClient } from '@orpc/contract';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import type { contract } from '@vers/workshop-contract';
import { startFightClient } from './start-fight-client';

type WorkshopClient = ContractRouterClient<typeof contract>;

const fights = startFightClient();

const server: Pick<WorkshopClient, 'content' | 'draft'> = createORPCClient(
  new RPCLink({ origin: globalThis.location.origin, url: '/rpc' }),
);

export const api = {
  fight: createTanstackQueryUtils(fights.calls, { path: ['fight'] }),
  draft: createTanstackQueryUtils(server.draft, { path: ['draft'] }),
  content: createTanstackQueryUtils(server.content, { path: ['content'] }),
};
