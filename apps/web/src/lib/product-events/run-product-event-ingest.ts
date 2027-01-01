import type { ProductEvent } from '@vers/product-events';
import { startProductEvents } from '../../start-product-events';
import { loadSessionActor } from '../rpc/load-session-actor';

const sendStampedProductEvent = startProductEvents();

export async function runProductEventIngest(event: ProductEvent): Promise<void> {
  // arrival time, captured before session resolution so stage ordering never reflects
  // session-service latency
  const timestamp = new Date();

  const actor = await loadSessionActor();

  if (actor.kind !== 'actor') {
    return;
  }

  await sendStampedProductEvent({
    ...event,
    sessionID: actor.sessionID,
    timestamp,
    userID: actor.userID,
  });
}
