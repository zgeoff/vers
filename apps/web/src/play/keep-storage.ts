import type { GameParts } from '@vers/game-client/game';
import { toSettledResult } from '@zgeoff/std';
import { match } from 'ts-pattern';

type StorageAnswer = Awaited<ReturnType<GameParts['readStorage']>>;

// Asks the browser to keep what the game saves, because one that is short of space clears a site's
// data unless it has agreed. A browser can ask the player first.
export async function keepStorage(
  storage: Pick<StorageManager, 'persist' | 'persisted'> | undefined,
): Promise<StorageAnswer> {
  if (storage === undefined) {
    return 'not-offered';
  }

  const answer = await toSettledResult(askToKeep(storage));

  return match(answer)
    .returnType<StorageAnswer>()
    .with({ status: 'rejected' }, () => 'not-offered')
    .with({ status: 'fulfilled' }, (settled) => (settled.value ? 'kept' : 'best-effort'))
    .exhaustive();
}

async function askToKeep(storage: Pick<StorageManager, 'persist' | 'persisted'>): Promise<boolean> {
  const isKept = await storage.persisted();

  return isKept || storage.persist();
}
