import { mkdir, mkdtemp } from 'node:fs/promises';
import { resolve } from 'node:path';
import { checkRevision } from './check-revision';
import { readRules } from './read-rules';
import { runFixtures } from './run-fixtures';
import { runRulesBuild } from './run-rules-build';
import { runBrowser } from './runtime/run-browser';
import { runCommand } from './runtime/run-command';
import { runHermes } from './runtime/run-hermes';

const root = resolve(import.meta.dir, '../../..');
const parent = resolve(root, 'tmp/rules');

await mkdir(parent, { recursive: true });

const directory = await mkdtemp(resolve(parent, 'run-'));

const recorded = resolve(root, 'modules/simulation/rules/chains/results.json');

const file = await runRulesBuild();
const rules = await readRules(file.source);

await checkRevision(rules, root, process.env['RULES_BASE'] ?? 'HEAD');

const results = runFixtures(rules);
const path = resolve(directory, `${file.hash}.js`);

await Bun.write(path, file.source);
await Bun.write(resolve(directory, `${file.hash}.results.json`), JSON.stringify(results.results));

console.log({
  path,
  hash: file.hash,
  gzipBytes: file.gzipBytes,
  dropHash: results.dropHash,
  mapHash: results.mapHash,
});

const targets = process.argv.slice(2);

if (targets.includes('--record')) {
  await Bun.write(recorded, `${JSON.stringify(results, null, 2)}\n`);
} else {
  const expected: unknown = await Bun.file(recorded).json();

  if (!Bun.deepEquals(results, expected)) {
    throw new Error('Recorded rules results differ');
  }
}

const build = await Bun.build({
  entrypoints: [resolve(import.meta.dir, 'run-fixtures.ts')],
  target: 'browser',
  format: 'esm',
  minify: true,
});

const [output] = build.outputs;

if (!output || build.outputs.length !== 1) {
  throw new Error('Expected one fixture runner');
}

const fixtures = await output.text();

const fixturePath = resolve(directory, 'fixtures.js');

await Bun.write(fixturePath, fixtures);

const engines =
  targets.length > 0
    ? targets
    : ['compiled', 'bare', 'chromium', 'firefox', 'webkit', 'hermes-013', 'hermes-v1'];

for (const engine of engines) {
  if (engine === 'service' || engine === 'service-deadlines') {
    await runCommand(['bun', resolve(root, 'scripts/src/bin/write-game-image.ts')]);

    const binary = resolve(directory, 'replay-service');

    await runCommand([
      'bun',
      'build',
      '--compile',
      '--entry-naming',
      '[name].[ext]',
      resolve(root, 'services/replay/src/main.ts'),
      resolve(root, 'services/replay/src/replay-worker.ts'),
      resolve(root, 'adapters/link-http/src/watch.ts'),
      '--outfile',
      binary,
    ]);

    await runCommand([
      'bun',
      resolve(root, 'testing/foundation/src/check-replay.ts'),
      binary,
      path,
      file.hash,
      recorded,
      engine,
    ]);

    console.log('Compiled replay service matched');
    continue;
  }

  if (engine === '--record' || engine === 'bun') {
    continue;
  }

  const answer = await runEngine(engine);

  const actual: unknown = JSON.parse(answer);

  if (!Bun.deepEquals(actual, results)) {
    throw new Error(`Rules differ in ${engine}`);
  }

  console.log(`${engine} matched`);
}

async function runEngine(engine: string) {
  if (engine === 'chromium' || engine === 'firefox' || engine === 'webkit') {
    return runBrowser(engine, file.source, fixtures);
  }

  if (engine === 'bare') {
    const destination = resolve(directory, 'bare.json');

    await runCommand([
      'node',
      '--experimental-vm-modules',
      resolve(import.meta.dir, 'runtime/bare.ts'),
      path,
      fixturePath,
      destination,
    ]);

    return Bun.file(destination).text();
  }

  if (engine === 'compiled') {
    const binary = resolve(directory, 'replay');

    await runCommand([
      'bun',
      'build',
      resolve(import.meta.dir, 'runtime/replay.ts'),
      '--compile',
      '--outfile',
      binary,
    ]);

    return runCommand([binary, path, file.hash, recorded]);
  }

  if (engine === 'hermes-013' || engine === 'hermes-v1') {
    const runtime = process.env[engine === 'hermes-013' ? 'HERMES_013' : 'HERMES_V1_ARCHIVE'];

    return runHermes(engine, runtime, path, fixturePath);
  }

  throw new Error(`Unknown rules runtime ${engine}`);
}
