const headers = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
};

const server = Bun.serve({
  hostname: '127.0.0.1',
  port: 43_168,
  routes: {
    '/trial.html': () => new Response(Bun.file('dist/trial.html'), { headers }),
    '/trial.js': () => new Response(Bun.file('dist/trial.js'), { headers }),
    '/trial-worker.js': () => new Response(Bun.file('dist/trial-worker.js'), { headers }),
    '/sqlite-worker.js': () => new Response(Bun.file('dist/sqlite-worker.js'), { headers }),
    '/sqlite3.wasm': () => new Response(Bun.file('dist/sqlite3.wasm'), { headers }),
  },
});

console.log(new URL('/trial.html', server.url).href);
