import { createCsrfMiddleware, createStart } from '@tanstack/react-start';
import { readServerFnResponse } from './lib/offline/read-server-fn-response';
import { functionFaults } from './start-function-faults';

// Start installs this middleware on its own only while no Start instance file exists, so the
// instance registers it explicitly or every server function loses its cross-site request check
const rejectCrossSiteRequests = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === 'serverFn',
});

export const startInstance = createStart(() => ({
  functionMiddleware: [functionFaults],
  requestMiddleware: [rejectCrossSiteRequests],
  serverFns: { fetch: readServerFnResponse },
}));
