import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { runRulesBuild } from './run-rules-build';

export async function runPreviewBuild() {
  const fixture = await Bun.file('modules/workshop/woods.json').text();

  assert.equal(sha(fixture), '7da5c7e571902e0310a90e4b3f1db7026a5943a8ca8f0e0880d79cf2f1472f7d');

  const pinned: unknown = await Bun.file('preview/fight-14.json').json();

  const data = JSON.stringify(pinned);

  assert.equal(sha(data), '6ca5b69e1df5f0cb769bf53b1e3880b637d2eed0334cfad9f7925cea81e34136');

  const release = await runRulesBuild();

  assert.equal(release.hash, 'c908a8bd2de3282c4d7ffd367cdc535bc76e05b9b2c1b5bfb4850fbf5b3f4205');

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
        /(?:apps|modules)\/workshop|libs\/game\/|modules\/(?:chain|effect-[^/]+|fight|game-client|item|rules|stats)\/|src\/(?:routes\/|router\.tsx|routeTree|lib\/rpc)|testing\//u,
      );
    }
  }

  console.log(release.hash, release.gzipBytes);
}

function sha(value: string) {
  return createHash('sha256').update(value).digest('hex');
}
