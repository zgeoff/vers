import { createFileRoute } from '@tanstack/react-router';
import { answerProductEvent } from '../../play/answer-product-event';
import { env } from '../../server/env';

export const Route = createFileRoute('/api/product-events')({
  server: {
    handlers: {
      POST: (opts) => answerProductEvent(opts.request, env.PUBLIC_URL),
    },
  },
});
