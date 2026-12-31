import { resolve } from 'node:path';

// Names the code that a workshop answer comes from. The commit is null when the working copy has
// changes of its own, or when there is no git to ask.
export async function readWorkingCopy() {
  const root = resolve(import.meta.dir, '../../..');

  const build = await Bun.build({
    entrypoints: [resolve(root, 'modules/rules/src/workshop/index.ts')],
    target: 'browser',
    format: 'esm',
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"' },
  });

  const [file] = build.outputs;

  if (!file || build.outputs.length !== 1) {
    throw new Error('Expected one rules bundle');
  }

  const bytes = await file.arrayBuffer();

  const rulesHash = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');

  return { rulesHash, commit: readCommit(root) };
}

function readCommit(root: string) {
  const git = Bun.which('git');

  if (git === null) {
    return null;
  }

  const status = Bun.spawnSync([git, 'status', '--porcelain'], { cwd: root });

  if (!status.success || status.stdout.length > 0) {
    return null;
  }

  const head = Bun.spawnSync([git, 'rev-parse', 'HEAD'], { cwd: root });

  return head.success ? head.stdout.toString().trim() : null;
}
