import { createServiceRoutes, runService, startListener } from '@vers/service-http';
import type { Boot } from '@vers/service-http';
import { configureLogging } from '@vers/telemetry-otel/logging';
import { createReplayRouter } from './create-replay-router';
import { openThread } from './open-thread';
import { startReplay } from './start-replay';

const callers = { play: ['game'], playChains: ['game'] } as const;

export function main(boot: Boot) {
  const settings = boot.settings;

  return startListener(boot, (link) =>
    startReplay({
      threads: settings.threads,
      openThread,
      clock: boot.clock,
      link: {
        open: (calls) => link.open(createServiceRoutes(createReplayRouter(calls), callers)),
      },
    }),
  );
}

if (import.meta.main) {
  await runService('replay', main, startLogging);
}

// Replay plays the rules files that it is sent, so it logs and sends nothing else out.
function startLogging(service: string) {
  configureLogging({ category: service, level: 'info', format: 'json' });

  return Promise.resolve();
}
