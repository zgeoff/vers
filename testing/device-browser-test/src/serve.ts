const page =
  '<!doctype html><html lang="en"><meta charset="utf-8"><title>Device store trial</title><script type="module" src="/store-trial.js"></script></html>';

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: 43_169,
  routes: {
    '/store-trial.html': () => new Response(page, { headers: { 'content-type': 'text/html' } }),
    '/store-trial.js': () => new Response(Bun.file('dist/store-trial.js')),
  },
});

console.log(new URL('/store-trial.html', server.url).href);
