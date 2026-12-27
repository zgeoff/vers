import { expect, onTestFinished, test } from 'bun:test';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { runInNewContext } from 'node:vm';
import { runRulesBuild } from '../run-rules-build';
import { writeHermesProgram } from './write-hermes-program';

test('it lowers the built file and fixtures without changing their results', async () => {
  const root = resolve(import.meta.dir, '../../../..');

  await mkdir(resolve(root, 'tmp'), { recursive: true });

  const directory = await mkdtemp(resolve(root, 'tmp/rules-lowering-'));

  onTestFinished(() => rm(directory, { recursive: true, force: true }));

  const original = await runRulesBuild();

  const rules = resolve(directory, `${original.hash}.js`);
  const fixtures = resolve(directory, 'fixtures.js');

  await Bun.write(rules, original.source);

  const entrypoint = resolve(import.meta.dir, '../run-fixtures.ts');

  const build = await Bun.build({
    entrypoints: [entrypoint],
    target: 'browser',
    format: 'esm',
    minify: true,
  });

  const [output] = build.outputs;

  if (!output) {
    throw new Error('Missing runner');
  }

  await Bun.write(fixtures, output);

  const program = await writeHermesProgram(rules, fixtures, 'hermes-v1');
  const source = await Bun.file(program).text();

  const expected: unknown = await Bun.file(
    resolve(root, 'modules/simulation/rules/chains/results.json'),
  ).json();

  const results: Array<unknown> = [];

  runInNewContext(source, { print: (value: string) => results.push(JSON.parse(value)) });

  expect(results).toStrictEqual([expected]);

  await Bun.write(rules, `\uFEFF${original.source}`);

  await expect(writeHermesProgram(rules, fixtures, 'hermes-v1')).rejects.toThrow(
    'Rules bytes differ',
  );
});
