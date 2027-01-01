import { join } from 'node:path';
import startingContent from '@vers/play/starting-content.json';
import { isContentDocument } from '@vers/rules/contract';
import { makePlayPage } from '@vers/web/play-page';
import invariant from 'tiny-invariant';
import { startSuiteWorld } from '../start-suite-world';

interface PreviewOptions {
  // holds the built page, in `play`
  readonly folder: string;
  readonly hostname: string;
  readonly port: number;

  // what the preview host checks in the health answer
  readonly commit: string;
  readonly origin: string;
}

// The page that players get, on the real services and the game's own content. Nobody signs in: each
// browser gets an account of its own, and everything goes when the preview stops.
export async function startPreview(options: PreviewOptions) {
  const site = makePlayPage({
    sentryOrigin: null,

    // a saved copy would show the last commit's page
    savedCopy: 'off',
    readScene: () => Promise.resolve('on'),
    serveFile: async (request, next) => {
      const file = Bun.file(join(options.folder, new URL(request.url).pathname));

      const isThere = await file.exists();

      return isThere ? new Response(file) : next();
    },
  });

  const serveSite = async (request: Request) => {
    const path = new URL(request.url).pathname;

    if (path === '/health') {
      return Response.json({ commit: options.commit, origin: options.origin });
    }

    const response = await site(request, () =>
      Promise.resolve(new Response(null, { status: 302, headers: { location: '/play' } })),
    );

    const cookies = new Bun.CookieMap(request.headers.get('cookie') ?? '');

    // a cache may keep the files that the page loads, and would hand one cookie to everyone
    if (cookies.has('account') || path.startsWith('/play/assets/')) {
      return response;
    }

    response.headers.append(
      'set-cookie',
      `account=${crypto.randomUUID()}; Path=/; HttpOnly; SameSite=Lax`,
    );

    return response;
  };

  const world = await startSuiteWorld('', serveSite, options.hostname, options.port);

  invariant(isContentDocument(startingContent), 'The starting content is no content document');

  await world.services.releaseContent(startingContent);

  return { url: world.url, stop: world.stop };
}
