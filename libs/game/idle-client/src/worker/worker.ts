// first so it runs before any imported module builds a schema
import '@vers/utils/disable-zod-jit';
import { ignoreRejection } from '@zgeoff/std';
import { createWorkerRuntime } from './create-worker-runtime';
import { createWriterGate } from './create-writer-gate';
import { startErrorReporting } from './start-error-reporting';

declare let self: SharedWorkerGlobalScope;

// reporting boots in the background: a fault before init resolves is dropped rather than delaying
// the first connection
const dsn: string | undefined = import.meta.env['VITE_SENTRY_DSN'];

const gate = createWriterGate({
  createRuntime: () => {
    ignoreRejection(
      startErrorReporting(dsn, { environment: import.meta.env.MODE }),
      'startErrorReporting logs its own failure, and the game runs without reports',
    );

    return createWorkerRuntime();
  },
  locks: navigator.locks,
});

self.addEventListener('connect', gate.handleConnect);
