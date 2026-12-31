import { resolve } from 'node:path';
import type { Code } from '@vers/workshop';

const source = resolve(import.meta.dir, '..');

// Builds the page and its fight worker, and gives each file by the path that a browser asks for.
export async function runPageBuild(code: Code): Promise<ReadonlyMap<string, Blob>> {
  const built = await Bun.build({
    entrypoints: [`${source}/page/main.tsx`, `${source}/worker/fight-worker.ts`],
    target: 'browser',
    naming: { entry: '[name].[ext]', asset: '[name]-[hash].[ext]' },
    define: { 'process.env.NODE_ENV': '"production"', __CODE__: JSON.stringify(code) },
  });

  const files = new Map<string, Blob>([['/', Bun.file(`${source}/page/index.html`)]]);

  for (const output of built.outputs) {
    files.set(output.path.replace(/^\.?\/?/u, '/'), output);
  }

  return files;
}
