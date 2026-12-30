import { implement } from '@orpc/server';
import { contract } from '@vers/keys-contract';
import type { KeyReaders } from './types';

export function createKeysRouter(keys: KeyReaders) {
  const os = implement(contract);

  return {
    readStageKey: os.readStageKey.handler(async (options) => {
      const input = options.input;

      const answer = await keys.readStageKey(input.avatarID, input.closingEntryID);

      return toHexKey(answer);
    }),
    readCraftKey: os.readCraftKey.handler(async (options) => {
      const input = options.input;

      const answer = await keys.readCraftKey(input.avatarID, input.burntItemID);

      return toHexKey(answer);
    }),
    readNodeKey: os.readNodeKey.handler(async (options) => {
      const input = options.input;

      const answer = await keys.readNodeKey(input.avatarID, input.nodeID);

      return toHexKey(answer);
    }),
  };
}

function toHexKey(answer: Awaited<ReturnType<KeyReaders['readStageKey']>>) {
  return { kind: answer.kind, key: Buffer.from(answer.key).toString('hex') };
}
