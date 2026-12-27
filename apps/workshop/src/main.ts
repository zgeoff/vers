import { fileURLToPath } from 'node:url';
import { createRouterClient } from '@orpc/server';
import { runContractCLI } from '@zgeoff/orpc-cli';
import invariant from 'tiny-invariant';
import { cliConfig } from './cli-config';
import { createWorkshopRouter } from './create-workshop-router';

const bundle = await Bun.build({
  entrypoints: [fileURLToPath(import.meta.resolve('@vers/rules/workshop'))],
  target: 'browser',
  format: 'esm',
  minify: true,
  define: { 'process.env.NODE_ENV': '"production"' },
});

const [file] = bundle.outputs;

invariant(file && bundle.outputs.length === 1);

const bytes = await file.arrayBuffer();

const rulesHash = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');

function readCommit() {
  const git = Bun.which('git');

  if (git === null) {
    return null;
  }

  const status = Bun.spawnSync([git, 'status', '--porcelain']);

  if (!status.success || status.stdout.length > 0) {
    return null;
  }

  const head = Bun.spawnSync([git, 'rev-parse', 'HEAD']);

  return head.success ? head.stdout.toString().trim() : null;
}

const commit = readCommit();
const client = createRouterClient(createWorkshopRouter({ rulesHash, commit }));

process.exitCode = await runContractCLI({
  ...cliConfig,
  client,
  argv: process.argv.slice(2),
  version: commit ?? rulesHash,
  io: {
    readTextFile: (path) => (path === '-' ? Bun.stdin.text() : Bun.file(path).text()),
    writeStdout: (text) => {
      process.stdout.write(text);
    },
    writeStderr: (text) => {
      process.stderr.write(text);
    },
  },
});
