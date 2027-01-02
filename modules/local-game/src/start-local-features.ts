import { startFeatures } from '@vers/feature';
import type { FeaturesParts } from '@vers/feature';
import { featuresShape } from '@vers/feature/tables';
import { soloFeatures } from './features.generated';
import { startFile } from './files/start-file';
import type { Files } from './types';

interface LocalFeaturesParts extends Pick<FeaturesParts, 'askEveryMs' | 'clock' | 'game' | 'link'> {
  readonly files: Files;
}

export function startLocalFeatures(parts: LocalFeaturesParts) {
  return startFeatures({
    link: parts.link,
    file: startFile(parts.files, featuresShape),
    game: parts.game,
    features: soloFeatures,
    clock: parts.clock,
    askEveryMs: parts.askEveryMs,

    // nothing leaves this computer, where the features log each fault
    reportError: () => {},
  });
}
