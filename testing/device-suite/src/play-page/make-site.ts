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
export function makeSite(site: Site): ReturnType<typeof makePlayPage> {
  const findEdit = (request: Request) =>
    [...site.edits].find(([script]) => request.url.includes(`/${script}-`))?.[1];

  const servePage = makePlayPage({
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

  return async (request, next) => {
    const isChanged = findEdit(request) !== undefined;

    const response = await servePage(request, next);

    // A build's script never changes at its address, so browsers keep it for a year. A changed one
    // is at the same address as the script that takes its place.
    if (isChanged) {
      response.headers.set('Cache-Control', 'no-store');
    }

    return response;
  };
}
