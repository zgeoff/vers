import { configureLogging, createOTLPLogSink } from './logging';
import { startMetricsExport, startTraceExport } from './otel';

interface StartSignalsOptions {
  readonly format: 'json' | 'pretty';
  readonly level: 'debug' | 'error' | 'info' | 'warn';
  readonly serviceName: string;

  // takes each part's stop as the part starts, so a failure halfway still stops the earlier ones
  readonly addStop: (stop: () => Promise<void>) => void;
}

export function startSignals(options: StartSignalsOptions): void {
  const serviceName = options.serviceName;
  const logging = { category: serviceName, format: options.format, level: options.level };

  if (process.env['OTEL_EXPORTER_OTLP_ENDPOINT'] === undefined) {
    configureLogging(logging);

    return;
  }

  const logs = createOTLPLogSink({ serviceName });

  configureLogging({ ...logging, sinks: [logs.sink] });

  options.addStop(logs.flush);
  options.addStop(startTraceExport({ serviceName }).stop);
  options.addStop(startMetricsExport({ serviceName }).stop);
}
