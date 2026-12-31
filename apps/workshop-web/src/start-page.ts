import { RPCHandler } from '@orpc/server/fetch';
import type { Code, createWorkshopRouter } from '@vers/workshop';
import { isOwnRequest } from './server/is-own-request';
import { runPageBuild } from './server/run-page-build';

interface PageParts {
  readonly code: Code;
  readonly router: ReturnType<typeof createWorkshopRouter>;
  readonly port: number;
}

// Serves the page to this computer alone. The fights run in the page, so only drafts and content
// have calls here.
export async function startPage(parts: PageParts) {
  const files = await runPageBuild(parts.code);

  const calls = new RPCHandler({ draft: parts.router.draft, content: parts.router.content });

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: parts.port,

    // a check of the content plays thousands of fights
    idleTimeout: 60,
    fetch: async (request, listener) => {
      const url = new URL(request.url);

      if (!isOwnRequest(request, listener.url.host)) {
        return new Response('Open the workshop at the address that it printed.', { status: 403 });
      }

      const called = await calls.handle(request, { prefix: '/rpc' });

      if (called.matched) {
        return called.response;
      }

      const file = files.get(url.pathname);

      // no other site can show the page in a frame, and trick a click on Delete or Publish
      return file
        ? new Response(file, { headers: { 'content-security-policy': "frame-ancestors 'none'" } })
        : new Response('Not found', { status: 404 });
    },
  });

  return { url: server.url.href, stop: () => server.stop(true) };
}
