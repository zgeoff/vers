import { runService, startListener } from '@vers/service-http';
import type { Boot } from '@vers/service-http';
import { statNames } from '@vers/stats/names';
import { openThread } from './open-thread';
import { startReplay } from './start-replay';

export function main(boot: Boot) {
  const settings = boot.settings;

  return startListener({ ...boot, statNames }, (link) =>
    startReplay({ link, threads: settings.threads, openThread, clock: boot.clock }),
  );
}

if (import.meta.main) {
  await runService('replay', main);
}
