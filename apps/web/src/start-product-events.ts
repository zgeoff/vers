import type { StampedProductEvent } from '@vers/product-events';
import { makeProductEventSender } from '@vers/product-events-tinybird';
import { env } from './server/env';
import { logger } from './server/logger';

// Answers with the send of one event, which does nothing where Tinybird isn't set up.
export function startProductEvents(): (event: StampedProductEvent) => Promise<void> {
  if (env.TINYBIRD_URL === undefined || env.TINYBIRD_INGEST_TOKEN === undefined) {
    return () => Promise.resolve();
  }

  const sendProductEvent = makeProductEventSender({
    token: env.TINYBIRD_INGEST_TOKEN,
    url: env.TINYBIRD_URL,
  });

  return async (event) => {
    const delivered = await sendProductEvent(event);

    if (!delivered) {
      logger.warn('product event delivery failed', { eventName: event.name });
    }
  };
}
