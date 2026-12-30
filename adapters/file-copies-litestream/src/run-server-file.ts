import { chownSync } from 'node:fs';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import type { FileShape } from '@vers/sqlite';
import { startMetricsExport } from '@vers/telemetry-otel/otel';
import { systemClock } from '@zgeoff/std';
import { match } from 'ts-pattern';
import { startCopyMetrics } from './litestream/start-copy-metrics';
import { readServerFileSettings } from './read-server-file-settings';
import { restoreFile } from './restore/restore-file';
import { startServerFile } from './start-server-file';
import type { ServerFile } from './types';

interface ServerFileOptions {
  readonly shape: FileShape;
  readonly waitMs: number;
}

// The program `server-file`, which each service that holds a file ships beside itself.
export async function runServerFile(options: ServerFileOptions): Promise<void> {
  const parsed = parseArgs({
    allowPositionals: true,
    options: { at: { type: 'string' } },
  });

  const settings = readServerFileSettings(parsed.positionals, parsed.values.at, process.env);

  if (settings.kind === 'refused') {
    console.error('settings', settings.field, settings.message);

    process.exitCode = 1;

    return;
  }

  leaveRoot(dirname(settings.path));

  const file: ServerFile = {
    ...options,
    path: settings.path,
    litestream: { binary: 'litestream', config: '/etc/litestream.yml', env: process.env },
    clock: systemClock,
  };

  process.exitCode = await match(settings.command)
    .with({ kind: 'restore' }, async (command) => {
      const restored = await restoreFile(file, command.at);

      console.log(JSON.stringify(restored));

      return restored.kind === 'restored' ? 0 : 1;
    })
    .with({ kind: 'start' }, () => runStart(file))
    .exhaustive();
}

const NOBODY = 65_534;

// Fly mounts a volume as root, so only root can hand its folder to the user that runs the service.
function leaveRoot(folder: string) {
  if (process.getuid?.() !== 0) {
    return;
  }

  chownSync(folder, NOBODY, NOBODY);
  process.setgroups?.([NOBODY]);
  process.setgid?.(NOBODY);
  process.setuid?.(NOBODY);
}

async function runStart(file: ServerFile): Promise<number> {
  const stop = new AbortController();

  const handleStop = () => {
    stop.abort();
  };

  process.once('SIGINT', handleStop);
  process.once('SIGTERM', handleStop);

  const metricsExport =
    process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] === undefined
      ? null
      : startMetricsExport({ serviceName: file.shape.name });

  const stopCopyMetrics = startCopyMetrics(file);

  try {
    return await startServerFile(file, 'server', stop.signal);
  } finally {
    stopCopyMetrics();

    await metricsExport?.stop();
  }
}
