import { join } from 'node:path';
import { makePlayPage } from '@vers/web/play-page';
import type { EditScript } from './types';

interface Site {
  // the folder of one build of the page
  readonly built: string;
  readonly savedCopy: 'off' | 'on';

  // a changed script, by the name that it has without its hash
  readonly edits: ReadonlyMap<string, EditScript>;
}

// the page as one build of the web server gives it
export function makeSite(site: Site) {
  const findEdit = (request: Request) =>
    [...site.edits].find(([script]) => request.url.includes(`/${script}-`))?.[1];

  const page = makePlayPage({
    sentryOrigin: null,
    savedCopy: site.savedCopy,
    scene: 'on',
    serveFile: async (request, next) => {
      const file = Bun.file(join(site.built, new URL(request.url).pathname));

      const isThere = await file.exists();

      if (!isThere) {
        return next();
      }

      const edit = findEdit(request);

      if (edit === undefined) {
        return new Response(file);
      }

      const script = await file.text();

      return new Response(edit(script), { headers: { 'content-type': file.type } });
    },
  });

  // A real build gives a changed script a new hash, and the site serves each hashed file as immutable.
  // An edit keeps the name, so a browser could answer a reload from its copy of the script as it was
  // before the edit ended. WebKit sometimes does, and Chromium and Firefox fetch it again.
  return async (request: Request, next: () => Promise<Response>) => {
    const edited = findEdit(request) !== undefined;

    const response = await page(request, next);

    if (!edited) {
      return response;
    }

    const headers = new Headers(response.headers);

    headers.set('Cache-Control', 'no-store');

    return new Response(response.body, { headers, status: response.status });
  };
}
