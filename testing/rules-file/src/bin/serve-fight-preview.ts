const root = 'preview/dist/';

const assets = new Map(
  ['app.js', 'app.css', 'worker.js', 'input.json', 'rules.js'].map((name) => [
    `/${name}`,
    Bun.file(root + name),
  ]),
);

const commit = process.env['PREVIEW_COMMIT'];
const previewURL = process.env['PREVIEW_URL'] ?? '';
const address = previewURL === '' ? 'http://127.0.0.1:8080' : previewURL;

const origin = new URL(address);

const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>vers | Activity</title><link rel="stylesheet" href="/app.css"></head><body><div id="root"></div><script type="module" src="/app.js"></script></body></html>`;

Bun.serve({
  hostname: process.env['PREVIEW_CONTAINER'] === '1' ? '0.0.0.0' : '127.0.0.1',
  port: 8080,
  async fetch(request) {
    const path = new URL(request.url).pathname;

    if (request.method !== 'GET') {
      return new Response(null, { status: 405 });
    }

    if (path === '/health') {
      const files = await Promise.all([...assets.values()].map((file) => file.exists()));

      const ready = files.every(Boolean);

      return Response.json({ commit, origin: origin.origin }, { status: ready ? 200 : 503 });
    }

    const body = assets.get(path);

    if (body) {
      return new Response(body, { headers: { 'Cache-Control': 'no-store' } });
    }

    if (path !== '/' && path !== '/activity') {
      return new Response(null, { status: 404 });
    }

    return new Response(html, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Security-Policy':
          "default-src 'self'; style-src 'self' 'unsafe-inline'; font-src data:; worker-src 'self'; object-src 'none'; base-uri 'none'",
      },
    });
  },
});
