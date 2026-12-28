import { metrics } from '@opentelemetry/api';

const failures = metrics.getMeter('@vers/feature').createCounter('vers.features.report_failures', {
  description: 'Report transactions rolled back by feature',
  unit: '{failure}',
});

export function recordReportFailure(feature: string) {
  failures.add(1, { feature });
}
