import { flushErrorReports, startErrorReporting } from '@vers/telemetry-otel';
import { configureLogging } from '@vers/telemetry-otel/logging';
import { startMetricsExport, startTraceExport } from '@vers/telemetry-otel/otel';
import { readSettings } from './read-settings';
import type { Boot, Listening, Settings } from './types';

export async function runService(
  service: Settings['service'],
  start: (boot: Boot) => Promise<Listening>,
) {
  const result = readSettings(service, process.env);

  if (result.kind === 'refused') {
    console.error('settings', result.field, result.message);

    process.exitCode = 1;

    return;
  }

  let step = 'telemetry';
  const cleanup: Array<() => Promise<void> | void> = [];

  const stop = async (code: number) => {
    const deadline = setTimeout(() => process.exit(1), 10_000);

    for (const dispose of cleanup.toReversed()) {
      try {
        await dispose();
      } catch (error) {
        console.error('stop', error);

        code = 1;
      }
    }

    clearTimeout(deadline);

    process.exitCode = code;
  };

  try {
    configureLogging({ category: service, level: 'info', format: 'json' });

    if (service !== 'replay') {
      await startErrorReporting(process.env['SENTRY_DSN']);

      cleanup.push(async () => {
        await flushErrorReports();
      });

      if (process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] !== undefined) {
        cleanup.push(startTraceExport({ serviceName: service }).stop);

        const metrics = startMetricsExport({ serviceName: service });

        cleanup.push(metrics.stop);
      }
    }

    const running = await start({
      settings: result.settings,
      clock: { now: Date.now },
      beginStep: (name) => {
        step = name;
      },
    });

    cleanup.push(running.stop);

    const signal = Promise.withResolvers<void>();

    const handleStop = () => {
      signal.resolve();
    };

    process.once('SIGINT', handleStop);
    process.once('SIGTERM', handleStop);

    await Promise.race([signal.promise, running.replaced]);

    await stop(0);
  } catch (error) {
    console.error(service, step, error);

    await stop(1);
  }
}
