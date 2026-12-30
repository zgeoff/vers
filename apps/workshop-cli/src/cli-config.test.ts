import { expect, test } from 'bun:test';
import { buildCLISnapshot } from '@zgeoff/orpc-cli';
import { cliConfig } from './cli-config';

test('it matches the committed command snapshot', async () => {
  const committed = await Bun.file(new URL('../cli.json', import.meta.url)).text();

  expect(
    JSON.parse(buildCLISnapshot(cliConfig)),
    'run bun run --cwd apps/workshop-cli snapshot',
  ).toStrictEqual(JSON.parse(committed));
});
