// The built server bundle owns all request handling; this file only starts the Node process
// listening.
import { serve } from 'srvx';

const serverBuild = await import('./dist/server/server.js');

// srvx already reads `PORT` (defaulting to 3000) on its own — no need to thread it through here
serve({
  fetch: handleRequest,

  // a server function's form is read whole before any limit of its own runs
  maxRequestBodySize: 4 * 1024 * 1024,
});

function handleRequest(request) {
  return serverBuild.default.fetch(request);
}
