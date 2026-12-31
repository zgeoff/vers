import { startKeys } from '@vers/keys/start-keys';
import type { LootKeys } from '@vers/play/contract';

export interface OnlineKeys {
  readonly keys: LootKeys;
  readonly stop: () => Promise<void>;
}

// Runs the keys service in this process, and hands back the calls it would serve over HTTP.
export async function startOnlineKeys(root: Uint8Array): Promise<OnlineKeys> {
  const opened = Promise.withResolvers<LootKeys>();

  const service = await startKeys({
    root,
    link: {
      open: (calls) => {
        opened.resolve(calls);

        return Promise.resolve({ stop: () => Promise.resolve() });
      },
    },
  });

  return { keys: await opened.promise, stop: service.stop };
}
