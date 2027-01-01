import { flushErrorReports } from './flush-error-reports';
import { configureLogging, createOTLPLogSink } from './logging';
import { startMetricsExport, startTraceExport } from './otel';
import { startErrorReporting } from './start-error-reporting';

// Hands over each part's stop as the part starts, so a failure halfway still stops the earlier ones.
export async function startTelemetry(
  serviceName: string,
  addStop: (stop: () => Promise<void>) => void,
): Promise<void> {
  if (process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] === undefined) {
    configureLogging({ category: serviceName, level: 'info', format: 'json' });
  } else {
    const logs = createOTLPLogSink({ serviceName });

    configureLogging({ category: serviceName, level: 'info', format: 'json', sinks: [logs.sink] });
    addStop(logs.flush);
    addStop(startTraceExport({ serviceName }).stop);
    addStop(startMetricsExport({ serviceName }).stop);
  }

  await startErrorReporting(process.env['SENTRY_DSN']);

  addStop(async () => {
    await flushErrorReports();
  });
}
