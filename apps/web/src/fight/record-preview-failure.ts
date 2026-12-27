import { metrics } from '@opentelemetry/api';

export function recordPreviewFailure() {
  const failures = metrics.getMeter('@vers/web').createCounter('vers.web.fight_preview.failures', {
    description: 'Sample fights that failed to load or run.',
    unit: '{failure}',
  });

  failures.add(1);
}
