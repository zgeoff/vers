import { metrics } from '@opentelemetry/api';

export function recordWrongPassword(): void {
  // resolved on every call, so the counter binds to the meter provider that the process registers
  const counter = metrics
    .getMeter('@vers/accounts')
    .createCounter('vers.accounts.wrong_passwords', {
      description: 'password checks refused, for an unknown email too',
      unit: '{check}',
    });

  counter.add(1);
}
