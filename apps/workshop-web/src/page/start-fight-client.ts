import { createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/message-port';
import type { ContractRouterClient } from '@orpc/contract';
import type { contract } from '@vers/workshop-contract';

interface FightClient {
  readonly calls: ContractRouterClient<typeof contract>['fight'];
  readonly stop: () => void;
}

// Starts a worker that plays fights, one call at a time.
export function startFightClient(): FightClient {
  const channel = new MessageChannel();
  const worker = new Worker('/fight-worker.js', { type: 'module' });

  worker.postMessage(null, [channel.port2]);
  channel.port1.start();

  return {
    calls: createORPCClient(new RPCLink({ port: channel.port1 })),
    stop: () => {
      worker.terminate();
      channel.port1.close();
    },
  };
}
