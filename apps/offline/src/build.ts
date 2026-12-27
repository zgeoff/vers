import { dirname, join } from 'node:path';

const assets = [
  '/',
  '/index.html',
  '/sqlite3.wasm',
  '/main.js',
  '/game-worker.js',
  '/features-worker.js',
];

const revision = process.env['GIT_SHA'] ?? Bun.randomUUIDv7();

const result = await Bun.build({
  entrypoints: ['main', 'service-worker', 'game-worker', 'features-worker'].map(
    (name) => `src/${name}.ts`,
  ),
  outdir: 'dist',
  target: 'browser',
  define: { __ASSETS__: JSON.stringify(assets), __REVISION__: JSON.stringify(revision) },
});

if (!result.success) {
  throw new AggregateError(result.logs, 'Offline build failed');
}

await Bun.write('dist/index.html', Bun.file('src/index.html'));

const wasm = join(
  dirname(Bun.resolveSync('@vers/sqlite-browser', import.meta.dir)),
  '../node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm',
);

await Bun.write('dist/sqlite3.wasm', Bun.file(wasm));
