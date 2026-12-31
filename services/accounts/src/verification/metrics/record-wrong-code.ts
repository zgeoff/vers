import { metrics } from '@opentelemetry/api';

export function recordWrongCode(): void {
  // resolved on every call, so the counter binds to the meter provider that the process registers
  const counter = metrics.getMeter('@vers/accounts').createCounter('vers.accounts.wrong_codes', {
    description: 'emailed or authenticator codes refused because they were wrong',
    unit: '{check}',
  });

  counter.add(1);
}
