import { flushErrorReports } from './flush-error-reports';
import { startErrorReporting } from './start-error-reporting';
import { startSignals } from './start-signals';

// Hands over each part's stop as the part starts, so a failure halfway still stops the earlier ones.
export async function startTelemetry(
  serviceName: string,
  addStop: (stop: () => Promise<void>) => void,
): Promise<void> {
  for (const stop of startSignals({ serviceName, level: 'info', format: 'json' })) {
    addStop(stop);
  }

  await startErrorReporting(process.env['SENTRY_DSN']);

  addStop(async () => {
    await flushErrorReports();
  });
}
