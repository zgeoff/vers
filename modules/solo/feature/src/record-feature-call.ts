import { metrics } from '@opentelemetry/api';

const meter = metrics.getMeter('@vers/feature');

const calls = meter.createCounter('vers.features.calls', {
  description: 'Feature calls by outcome',
  unit: '{call}',
});

const duration = meter.createHistogram('vers.features.duration', {
  description: 'Time to answer a feature call',
  unit: 'ms',
});

export function recordFeatureCall(feature: string, call: string, kind: string, elapsedMs: number) {
  calls.add(1, { feature, call, kind });
  duration.record(elapsedMs, { feature, call, kind });
}
