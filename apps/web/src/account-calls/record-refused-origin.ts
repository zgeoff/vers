import { metrics } from '@opentelemetry/api';

export function recordRefusedOrigin(): void {
  // resolved on every call, so the counter binds to the meter provider that the process registers
  const counter = metrics.getMeter('@vers/web').createCounter('vers.web.refused_origins', {
    description: 'account calls with a session cookie that came from another site',
    unit: '{request}',
  });

  counter.add(1);
}
