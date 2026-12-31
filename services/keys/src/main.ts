import { createServiceRoutes, runService, startListener } from '@vers/service-http';
import type { Boot } from '@vers/service-http';
import { reportUnexpectedError, startTelemetry } from '@vers/telemetry-otel';
import { createKeysRouter } from './create-keys-router';
import { startKeys } from './start-keys';

const callers = { readStageKey: ['game'], readCraftKey: ['game'], readNodeKey: ['game'] } as const;

export function main(boot: Boot) {
  const settings = boot.settings;

  return startListener(boot, (link) =>
    startKeys({
      root: settings.root,
      link: {
        open: (calls) => link.open(createServiceRoutes(createKeysRouter(calls), callers)),
      },
    }),
  );
}

if (import.meta.main) {
  await runService('keys', main, startTelemetry, reportUnexpectedError);
}
