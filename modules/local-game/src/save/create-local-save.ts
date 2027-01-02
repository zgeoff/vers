import type { LocalSave } from '@vers/device-contract';
import type { Clock } from '@zgeoff/std';
import { toSettledResult } from '@zgeoff/std';

const DOWNLOAD_LIMIT_MS = 30_000;

// null when the worker that was asked gave no answer
type Answer<Value> = Promise<Value | null>;

interface LocalSaveParts {
  readonly clock: Pick<Clock, 'schedule'>;

  // the device's own, which answers once the game holds every fight up to the tap
  readonly sendAll: () => Promise<{ readonly kind: string }>;
  readonly readFeatures: () => Answer<Uint8Array>;
  readonly makeCopy: (features: Uint8Array) => Answer<Blob>;
  readonly loadSave: (file: Blob) => Answer<Awaited<ReturnType<LocalSave<Blob>['load']>>>;
}

// How a player takes a save out of this browser and puts one in. The features are read before the
// game, so a copy never says that a quest was paid while its game lacks the gold.
export function createLocalSave(parts: LocalSaveParts): LocalSave<Blob> {
  const copySave = async () => {
    const sent = await parts.sendAll();

    const features = sent.kind === 'sent' ? await parts.readFeatures() : null;

    return features && parts.makeCopy(features);
  };

  return {
    download: async () => {
      const late = Promise.withResolvers<null>();

      const cancel = parts.clock.schedule(() => {
        late.resolve(null);
      }, DOWNLOAD_LIMIT_MS);

      const copied = await toSettledResult(Promise.race([copySave(), late.promise]));

      cancel();

      return copied.status === 'fulfilled' && copied.value !== null
        ? { kind: 'ready', file: copied.value }
        : { kind: 'refused' };
    },
    load: async (file) => {
      const answer = await parts.loadSave(file);

      return answer ?? { kind: 'refused', why: 'cannot-open' };
    },
  };
}
