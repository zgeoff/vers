import { configureLogging, createOTLPLogSink } from './logging';
import { startMetricsExport, startTraceExport } from './otel';

interface StartSignalsOptions {
  readonly format: 'json' | 'pretty';
  readonly level: 'debug' | 'error' | 'info' | 'warn';
  readonly serviceName: string;
}

// Starts the logs, the traces and the metrics, and answers with the stop of each.
export function startSignals(options: StartSignalsOptions): ReadonlyArray<() => Promise<void>> {
  const serviceName = options.serviceName;
  const logging = { category: serviceName, format: options.format, level: options.level };

  if (process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] === undefined) {
    configureLogging(logging);

    return [];
  }

  const logs = createOTLPLogSink({ serviceName });

  configureLogging({ ...logging, sinks: [logs.sink] });

  return [
    logs.flush,
    startTraceExport({ serviceName }).stop,
    startMetricsExport({ serviceName }).stop,
  ];
}
