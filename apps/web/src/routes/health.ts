import { createFileRoute } from '@tanstack/react-router';
import { buildWebHealth } from '../forwarding';
import { readServedCommit } from '../server/read-served-commit';

const startedAtMs = Math.floor(performance.timeOrigin);

export const Route = createFileRoute('/health')({
  server: {
    handlers: {
      GET: () => Response.json(buildWebHealth(readServedCommit(), startedAtMs)),
    },
  },
});
