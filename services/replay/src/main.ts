import { unbuilt } from '@vers/caller';
import { runService, startListener } from '@vers/link-http';
import type { Boot } from '@vers/link-http';
import { startReplay } from '@vers/replay';

export function main(boot: Boot) {
  const settings = boot.settings;

  return startListener(boot, (link) =>
    startReplay({ link, threads: settings.threads, openThread: unbuilt, clock: boot.clock }),
  );
}

if (import.meta.main) {
  await runService('replay', main);
}
