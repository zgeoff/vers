import { createFileRoute } from '@tanstack/react-router';
import { playerAccountsClient } from '../../lib/rpc/clients/player-accounts-client';
import { answerProductEvent } from '../../play/answer-product-event';
import { env } from '../../server/env';

export const Route = createFileRoute('/api/product-events')({
  server: {
    handlers: {
      POST: (opts) =>
        answerProductEvent(opts.request, {
          address: env.PUBLIC_URL,
          accounts: playerAccountsClient,
        }),
    },
  },
});
