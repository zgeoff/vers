import { metrics } from '@opentelemetry/api';

export function recordSignIn(app: 'browser' | 'desktop'): void {
  // resolved on every call, so the counter binds to the meter provider that the process registers
  const counter = metrics.getMeter('@vers/accounts').createCounter('vers.accounts.sign_ins', {
    description: 'sessions that a player signed in to, by the kind of app',
    unit: '{sign_in}',
  });

  counter.add(1, { app });
}
