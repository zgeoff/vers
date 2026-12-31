import { flushErrorReports } from './flush-error-reports';
import { configureLogging } from './logging';
import { startMetricsExport, startTraceExport } from './otel';
import { startErrorReporting } from './start-error-reporting';

// Hands over each part's stop as the part starts, so a failure halfway still stops the earlier ones.
export async function startTelemetry(
  serviceName: string,
  addStop: (stop: () => Promise<void>) => void,
): Promise<void> {
  configureLogging({ category: serviceName, level: 'info', format: 'json' });

  await startErrorReporting(process.env['SENTRY_DSN']);

  addStop(async () => {
    await flushErrorReports();
  });

  if (process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] !== undefined) {
    addStop(startTraceExport({ serviceName }).stop);
    addStop(startMetricsExport({ serviceName }).stop);
  }
}
