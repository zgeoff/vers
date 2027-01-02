import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';

// Serves one release of the app, at the paths where GitHub keeps them.
export function startReleaseSite(archive: string, build: number) {
  const bytes = readFileSync(archive);

  const file = {
    name: basename(archive),
    sha256: createHash('sha256').update(bytes).digest('hex'),
  };

  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    routes: {
      '/latest/download/desktop.json': Response.json({
        build,
        files: { linux: file, windows: file },
      }),
      [`/download/desktop-${build}/${file.name}`]: new Response(bytes),
    },
  });

  return { url: server.url.origin, stop: () => server.stop(true) };
}
