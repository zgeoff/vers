import { metrics } from '@opentelemetry/api';

export function recordStepUpFailure(): void {
  // Resolved on every call: the SDK returns the same instrument for an identical registration, and
  // resolving late keeps it bound to whichever meter provider the process registered at boot;
  // without one it is the API's no-op.
  const counter = metrics.getMeter('@vers/web').createCounter('vers.web.step_up_failures', {
    description: 'step-up attempts whose code did not pass',
    unit: '{attempt}',
  });

  counter.add(1);
}
