import { startFeatures } from '@vers/feature';
import type { FeaturesParts } from '@vers/feature';
import { featuresShape } from '@vers/feature/tables';
import { createGameClient } from '@vers/game-http';
import { createClientOptions, startListener } from '@vers/service-http';
import type { Boot } from '@vers/service-http';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { features } from './features.generated';
import { startFeaturesLink } from './start-features-link';

type Options = Partial<Pick<FeaturesParts, 'askEveryMs' | 'features' | 'removals'>>;

export function startFeaturesService(boot: Boot, options: Options = {}) {
  const settings = boot.settings;

  boot.beginStep?.('file');
  const opened = openFile((boot.openEngine ?? openBunEngine)(settings.file), featuresShape);

  if (opened.kind !== 'opened') {
    throw new Error(`file ${opened.kind}`);
  }

  return startListener(
    boot,
    (link) =>
      startFeatures({
        link: startFeaturesLink(link),
        file: opened.file,
        features,
        ...options,
        clock: boot.clock,
        reportError: (error) => {
          boot.reportError?.(error);
        },
        game: createGameClient(createClientOptions(boot, 'game'), statNames),
      }),
    opened.file,
  );
}
