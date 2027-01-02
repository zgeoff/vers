import { runService } from '@vers/service-http';
import type { Boot } from '@vers/service-http';
import { reportUnexpectedError, startTelemetry } from '@vers/telemetry-otel';
import { startFeaturesService } from './start-features-service';

export function main(boot: Boot) {
  return startFeaturesService(boot);
}

if (import.meta.main) {
  await runService('features', main, startTelemetry, reportUnexpectedError);
}
