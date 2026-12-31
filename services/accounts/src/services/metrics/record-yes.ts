import { metrics } from '@opentelemetry/api';

export function recordYes(): void {
  // resolved on every call, so the counter binds to the meter provider that the process registers
  const counter = metrics.getMeter('@vers/accounts').createCounter('vers.accounts.yeses', {
    description: "yeses signed for a player's sale, trade or burn",
    unit: '{yes}',
  });

  counter.add(1);
}
