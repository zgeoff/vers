import { startFeatures } from '@vers/feature';
import { featuresShape } from '@vers/feature/tables';
import { createGameClient } from '@vers/game-http';
import { createClientOptions, runService, startListener } from '@vers/service-http';
import type { Boot } from '@vers/service-http';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { features } from './features.generated';

export function main(boot: Boot) {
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
        link,
        file: opened.file,
        features,
        clock: boot.clock,
        game: createGameClient(createClientOptions(boot, 'game'), statNames),
      }),
    opened.file,
  );
}

if (import.meta.main) {
  await runService('features', main);
}
