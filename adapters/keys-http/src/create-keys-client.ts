import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import type { KeyAnswer } from '@vers/caller';
import { createServiceLink, readAnswer } from '@vers/caller/service-client';
import type { ServiceClientOptions } from '@vers/caller/service-client';
import { contract } from '@vers/keys-contract';
import type { LootKeys } from '@vers/play/contract';

const peer = { to: 'keys', timeoutMs: 2000 } as const;

export function createKeysClient(options: ServiceClientOptions): LootKeys {
  const link = createServiceLink(contract, peer, options);
  const client: RouterContractClient<typeof contract> = createORPCClient(link);

  return {
    readStageKey: (avatarID, closingEntryID) =>
      readKey(client.readStageKey({ avatarID, closingEntryID })),
    readCraftKey: (avatarID, burntItemID) =>
      readKey(client.readCraftKey({ avatarID, burntItemID })),
    readNodeKey: (avatarID, nodeID) => readKey(client.readNodeKey({ avatarID, nodeID })),
  };
}

async function readKey(call: ReturnType<RouterContractClient<typeof contract>['readStageKey']>) {
  const answer = await readAnswer(call);

  const key: KeyAnswer =
    answer.kind === 'unknown'
      ? answer
      : { kind: 'key', key: Uint8Array.from(Buffer.from(answer.key, 'hex')) };

  return key;
}
