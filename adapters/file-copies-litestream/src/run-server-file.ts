import { dirname } from 'node:path';
import { systemClock } from '@zgeoff/std';
import { match } from 'ts-pattern';
import { leaveRoot } from './leave-root';
import { startCopyMetrics } from './litestream/start-copy-metrics';
import { readServerFileSettings } from './read-server-file-settings';
import { restoreFile } from './restore/restore-file';
import { startServerFile } from './start-server-file';
import type { ServerFile } from './types';

interface MetricsExportOptions {
  readonly serviceName: string;
}

interface MetricsExport {
  readonly stop: () => Promise<void>;
}

interface ServerFileOptions extends Pick<ServerFile, 'openEngine' | 'shape' | 'waitMs'> {
  readonly startMetricsExport: (options: MetricsExportOptions) => MetricsExport;
}

// The program `server-file`, which each service that holds a file ships beside itself.
export async function runServerFile(options: ServerFileOptions): Promise<void> {
  const settings = readServerFileSettings(process.argv.slice(2), process.env);

  if (settings.kind === 'refused') {
    console.error('settings', settings.field, settings.message);

    process.exitCode = 1;

    return;
  }

  leaveRoot(dirname(settings.path));

  const file: ServerFile = {
    shape: options.shape,
    openEngine: options.openEngine,
    waitMs: options.waitMs,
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
    .with({ kind: 'start' }, () => runStart(file, options.startMetricsExport))
    .exhaustive();
}

async function runStart(
  file: ServerFile,
  startMetricsExport: ServerFileOptions['startMetricsExport'],
): Promise<number> {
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
