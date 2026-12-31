import { metrics } from '@opentelemetry/api';
import type { DeliverReply } from '../types';

// Counts a delivery that stopped before its last link, by what stopped it.
export function recordDelivery(outcome: DeliverReply['outcome']) {
  if (!('reason' in outcome)) {
    return;
  }

  metrics
    .getMeter('@vers/play')
    .createCounter('vers.play.stopped_deliveries', {
      description: 'Deliveries that waited, were refused or named an ended history',
      unit: '{delivery}',
    })
    .add(1, { outcome: outcome.kind, reason: outcome.reason });
}
