import { createFileRoute } from '@tanstack/react-router';
import { answerSignOut } from '../../play/answer-sign-out';
import { env } from '../../server/env';

export const Route = createFileRoute('/api/sign-out')({
  server: {
    handlers: {
      POST: (opts) => answerSignOut(opts.request, env.PUBLIC_URL),
    },
  },
});
