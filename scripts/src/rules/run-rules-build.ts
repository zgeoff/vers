import { resolve } from 'node:path';
import type { BunPlugin } from 'bun';

export async function runRulesBuild(plugins: Array<BunPlugin> = []) {
  const root = resolve(import.meta.dir, '../../..');

  const pin = await Bun.file(resolve(root, '.bun-version')).text();

  const version = pin.trim();

  if (Bun.version !== version) {
    throw new Error(`Build the rules with Bun ${version}`);
  }

  const build = await Bun.build({
    entrypoints: [resolve(root, 'modules/simulation/rules/src/index.ts')],
    target: 'browser',
    format: 'esm',
    splitting: false,
    minify: true,
    plugins,
    define: { 'process.env.NODE_ENV': '"production"' },
  });

  const [file] = build.outputs;

  if (!file || build.outputs.length !== 1) {
    throw new Error('Expected one rules file');
  }

  const source = await file.text();

  const scan = new Bun.Transpiler({ loader: 'js' }).scan(source);

  if (scan.imports.length > 0 || scan.exports.length !== 13) {
    throw new Error('Expected thirteen rules exports and no imports');
  }

  const bytes = new TextEncoder().encode(source);

  const gzipBytes = Bun.gzipSync(bytes).length;

  if (gzipBytes > 48_000) {
    throw new Error(`Rules exceed 48 KB at ${gzipBytes} gzip bytes`);
  }

  const hash = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');

  return { hash, source, gzipBytes };
}
