import type { Boot } from '@vers/service-http';
import { ASK_EVERY_MS } from './constants';
import type { createLocalServices } from './local/create-local-services';
import type { Registration } from './types';

type LocalServices = Pick<ReturnType<typeof createLocalServices>, 'features'>;

// The features of a completely offline world, or the service that an online one runs.
export async function loadFeatures(
  local: LocalServices | undefined,
  registration: Registration | undefined,
) {
  if (local) {
    return local.features;
  }

  const source = await import('@vers/features/start');

  if (!registration) {
    return {
      main: (boot: Boot) => source.startFeaturesService(boot, { askEveryMs: ASK_EVERY_MS }),
    };
  }

  const list = await import('@vers/features/list');

  const features = list.features.filter((feature) => registration.names.includes(feature.id));

  return {
    main: (boot: Boot) =>
      source.startFeaturesService(boot, {
        askEveryMs: ASK_EVERY_MS,
        features,
        removals: registration.removals,
      }),
  };
}
