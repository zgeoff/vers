import { runService, startListener } from '@vers/link-http';
import type { Boot } from '@vers/link-http';
import { startReplay } from '@vers/replay';
import { statNames } from '@vers/stats/names';
import { openThread } from './open-thread';

export function main(boot: Boot) {
  const settings = boot.settings;

  return startListener({ ...boot, statNames }, (link) =>
    startReplay({ link, threads: settings.threads, openThread, clock: boot.clock }),
  );
}

if (import.meta.main) {
  await runService('replay', main);
}
