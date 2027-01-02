import type { FeaturesParts } from '@vers/feature';
import { createPlayerRoutes } from '@vers/service-http';
import type { startListener } from '@vers/service-http';
import { createFeaturesRouter } from './create-features-router';

type HTTPLink = Parameters<Parameters<typeof startListener>[1]>[0];

// Serves the features' calls to players over HTTP.
export function startFeaturesLink(link: HTTPLink): FeaturesParts['link'] {
  return {
    open: (calls) => {
      const router = createFeaturesRouter(calls);

      return link.open(createPlayerRoutes(router));
    },
  };
}
