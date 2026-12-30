import { startFeatures } from '@vers/feature';
import { featuresShape } from '@vers/feature/tables';
import { createPeerCall, runService, startListener } from '@vers/service-http';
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
        game: {
          readAccountID: createPeerCall(boot, 'game', 'readAccountID'),
          openAvatarLedger: createPeerCall(boot, 'game', 'openAvatarLedger', statNames),
          openLedger: createPeerCall(boot, 'game', 'openLedger', statNames),
          readCompletion: createPeerCall(boot, 'game', 'readCompletion'),
          readReports: createPeerCall(boot, 'game', 'readReports'),
        },
      }),
    opened.file,
  );
}

if (import.meta.main) {
  await runService('features', main);
}
