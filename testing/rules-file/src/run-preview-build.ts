import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runRulesBuild } from './run-rules-build';

export async function runPreviewBuild() {
  const pinned: unknown = await Bun.file('preview/fight-14.json').json();

  const data = JSON.stringify(pinned);

  assert.equal(sha(data), 'c4556a47e9feba530a922579dc7d17f83ac8c21b2f6da274d248051bf1dd264a');

  const release = await runRulesBuild();

  const outdir = 'preview/dist';

  await Bun.write(`${outdir}/input.json`, data);
  await Bun.write(`${outdir}/rules.js`, release.source);

  for (const [name, entry] of [
    ['worker', 'start-fight-preview.ts'],
    ['app', 'preview.tsx'],
  ] as const) {
    const result = await Bun.build({
      entrypoints: [`apps/web/src/${entry}`],
      target: 'browser',
      outdir,
      naming: { entry: `${name}.[ext]` },
      minify: true,
      metafile: true,
      loader: { '.woff2': 'dataurl', '.woff': 'dataurl' },
      define: {
        'process.env.NODE_ENV': '"production"',
        RULES_HASH: JSON.stringify(release.hash),
        INPUT_HASH: JSON.stringify(sha(data)),
      },
    });

    assert.ok(result.metafile);

    for (const path of Object.keys(result.metafile.inputs)) {
      assert.doesNotMatch(
        path,
        /(?:apps|modules)\/workshop|libs\/game\/|modules\/game-client\/src\/(?!layout\/|fight\/(?:engagement|index|life-readout|mission-header)\.tsx?$)|modules\/(?:chain|effect-[^/]+|fight|item|rules|stats|worldmap)\/|src\/(?:routes\/|router\.tsx|routeTree|lib\/rpc)|testing\//u,
      );
    }
  }

  console.log(release.hash, release.gzipBytes);
}

function sha(value: string) {
  return createHash('sha256').update(value).digest('hex');
}
