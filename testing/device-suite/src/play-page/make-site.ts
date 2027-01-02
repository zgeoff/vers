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
  return makePlayPage({
    sentryOrigin: null,
    savedCopy: site.savedCopy,
    readScene: () => Promise.resolve('on'),
    serveFile: async (request, next) => {
      const file = Bun.file(join(site.built, new URL(request.url).pathname));

      const isThere = await file.exists();

      if (!isThere) {
        return next();
      }

      const edit = [...site.edits].find(([script]) => request.url.includes(`/${script}-`))?.[1];

      if (edit === undefined) {
        return new Response(file);
      }

      const script = await file.text();

      return new Response(edit(script), { headers: { 'content-type': file.type } });
    },
  });
}
