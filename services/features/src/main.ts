import { unbuilt } from '@vers/caller';
import { startFeatures } from '@vers/feature';
import { featuresShape } from '@vers/features-tables';
import { createPeerCall, runService, startListener } from '@vers/link-http';
import type { Boot } from '@vers/link-http';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { features } from './features.generated';

export function main(boot: Boot) {
  const settings = boot.settings;

  boot.beginStep?.('file');
  const opened = openFile(openBunEngine(settings.file), featuresShape);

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
          openAvatarLedger: unbuilt,
          openLedger: unbuilt,
          readReports: createPeerCall(boot, 'game', 'readReports'),
        },
      }),
    opened.file,
  );
}

if (import.meta.main) {
  await runService('features', main);
}
