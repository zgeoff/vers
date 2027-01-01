import { startNodeErrorReporting, startSignals } from '@vers/telemetry-otel/node';
import { findSpanTraceContext, withTraceContext } from '@vers/telemetry-otel/trace';
import type { env } from './server/env';
import type { TraceScope } from './types';

type TelemetrySettings = Pick<typeof env, 'isProduction' | 'LOGGING' | 'NODE_ENV' | 'SENTRY_DSN'>;

interface ServerTelemetry {
  readonly stop: () => Promise<void>;
  readonly traceScope: TraceScope;
}

export function startServerTelemetry(settings: TelemetrySettings): ServerTelemetry {
  const stops: Array<() => Promise<void>> = [];

  if (settings.isProduction && settings.SENTRY_DSN !== undefined) {
    startNodeErrorReporting(settings.SENTRY_DSN, { environment: settings.NODE_ENV });
  }

  startSignals({
    serviceName: 'app-web',
    format: settings.isProduction ? 'json' : 'pretty',
    level: settings.LOGGING,
    addStop: (stop) => {
      stops.push(stop);
    },
  });

  return {
    stop: async () => {
      await Promise.all(stops.map((stop) => stop()));
    },
    traceScope: { findSpanTrace: findSpanTraceContext, withTrace: withTraceContext },
  };
}
