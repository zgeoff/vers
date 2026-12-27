import { dirname, join } from 'node:path';

const result = await Bun.build({
  entrypoints: ['src/sqlite-worker.ts', 'src/browser/trial.ts', 'src/browser/trial-worker.ts'],
  naming: '[name].[ext]',
  outdir: 'dist',
  target: 'browser',
});

if (!result.success) {
  throw new AggregateError(result.logs, 'SQLite trial build failed');
}

const wasm = join(
  dirname(Bun.resolveSync('@vers/sqlite-browser', import.meta.dir)),
  '../node_modules/@sqlite.org/sqlite-wasm/dist/sqlite3.wasm',
);

await Bun.write('dist/sqlite3.wasm', Bun.file(wasm));
await Bun.write('dist/trial.html', Bun.file('src/browser/trial.html'));
