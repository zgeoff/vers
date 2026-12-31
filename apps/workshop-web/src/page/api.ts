import { createORPCClient } from '@orpc/client';
import { RPCLink as ServerLink } from '@orpc/client/fetch';
import { RPCLink as WorkerLink } from '@orpc/client/message-port';
import type { ContractRouterClient } from '@orpc/contract';
import { createTanstackQueryUtils } from '@orpc/tanstack-query';
import type { contract } from '@vers/workshop-contract';

type WorkshopClient = ContractRouterClient<typeof contract>;

const channel = new MessageChannel();
const worker = new Worker('/fight-worker.js', { type: 'module' });

worker.postMessage(null, [channel.port2]);
channel.port1.start();

const fights: WorkshopClient['fight'] = createORPCClient(new WorkerLink({ port: channel.port1 }));

const server: Pick<WorkshopClient, 'content' | 'draft'> = createORPCClient(
  new ServerLink({ origin: globalThis.location.origin, url: '/rpc' }),
);

export const api = {
  fight: createTanstackQueryUtils(fights, { path: ['fight'] }),
  draft: createTanstackQueryUtils(server.draft, { path: ['draft'] }),
  content: createTanstackQueryUtils(server.content, { path: ['content'] }),
};
