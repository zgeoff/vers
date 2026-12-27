import { expect, test } from 'bun:test';
import { buildCLISnapshot } from '@zgeoff/orpc-cli';
import { cliConfig } from './cli-config';

test('it matches the committed command snapshot', async () => {
  const committed = await Bun.file(new URL('../cli.json', import.meta.url)).text();

  expect(
    JSON.parse(buildCLISnapshot(cliConfig)),
    'run bun run --cwd apps/workshop snapshot',
  ).toStrictEqual(JSON.parse(committed));
});

test('it bundles the workshop router for a browser without Bun or Node', async () => {
  const bundle = await Bun.build({
    entrypoints: [import.meta.resolve('./create-workshop-router.ts').replace('file://', '')],
    target: 'browser',
  });

  expect(bundle.outputs).toHaveLength(1);
});
