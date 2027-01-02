import type { Boot } from '@vers/service-http';
import { ASK_EVERY_MS } from './constants';
import type { createLocalServices } from './local/create-local-services';

type LocalServices = Pick<ReturnType<typeof createLocalServices>, 'features'>;

// The features of a completely offline world, or the service that an online one runs.
export async function loadFeatures(local: LocalServices | undefined) {
  if (local) {
    return local.features;
  }

  const source = await import('@vers/features/start');

  return { main: (boot: Boot) => source.startFeaturesService(boot, ASK_EVERY_MS) };
}
