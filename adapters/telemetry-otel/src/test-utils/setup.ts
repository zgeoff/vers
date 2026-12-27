import { afterEach } from 'bun:test';
import { setImmediate } from 'node:timers/promises';
import { metrics } from '@opentelemetry/api';
import { registerBunTestCleanup } from '@vers/test-utils/bun';

// Finish Elysia's deferred afterResponse span before resetting the global provider.
afterEach(async () => {
  await setImmediate();
});

registerBunTestCleanup();

afterEach(() => {
  metrics.disable();
});
