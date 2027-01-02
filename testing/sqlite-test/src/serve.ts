// a Cross-Origin-Opener-Policy header makes WebKit load the page in a second process, and that load
// sometimes never ends: https://bugs.webkit.org/show_bug.cgi?id=325840
const server = Bun.serve({
  hostname: '127.0.0.1',
  port: 23_168,
  routes: {
    '/trial.html': () => new Response(Bun.file('dist/trial.html')),
    '/trial.js': () => new Response(Bun.file('dist/trial.js')),
    '/trial-worker.js': () => new Response(Bun.file('dist/trial-worker.js')),
    '/sqlite-worker.js': () => new Response(Bun.file('dist/sqlite-worker.js')),
    '/sqlite3.wasm': () => new Response(Bun.file('dist/sqlite3.wasm')),
  },
});

console.log(new URL('/trial.html', server.url).href);
