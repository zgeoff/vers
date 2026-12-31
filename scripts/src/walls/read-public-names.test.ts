import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { readPublicNames } from './read-public-names';

function setupTest() {
  const root = mkdtempSync(join(tmpdir(), 'public-names-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, source: string) => {
    const file = join(root, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, source);
  };

  write(
    'tsconfig.foundation.json',
    JSON.stringify({
      compilerOptions: { strict: true, types: [], module: 'preserve', target: 'esnext' },
      include: ['modules', 'libs'],
    }),
  );

  return { root, write };
}

test('it lists the types and values of each entry of a core package', async () => {
  const ctx = setupTest();

  ctx.write(
    'modules/play/package.json',
    JSON.stringify({
      name: '@vers/play',
      exports: { '.': './src/index.ts', './contract': './src/contract.ts' },
    }),
  );

  ctx.write('modules/play/src/open.ts', 'export const open = 1; export const hidden = 2;');

  ctx.write(
    'modules/play/src/index.ts',
    "export { open } from './open'; export interface Avatar { id: string }",
  );

  ctx.write('modules/play/src/contract.ts', 'export interface Calls { id: string }');

  const names = await readPublicNames(ctx.root);

  expect(names).toStrictEqual({
    '@vers/play': ['Avatar', 'open'],
    '@vers/play/contract': ['Calls'],
  });
});

test('it leaves out a package that is not part of the core', async () => {
  const ctx = setupTest();

  ctx.write(
    'modules/shop/package.json',
    JSON.stringify({ name: '@vers/shop', exports: { '.': './src/index.ts' } }),
  );

  ctx.write('modules/shop/src/index.ts', 'export const sell = 1;');

  const names = await readPublicNames(ctx.root);

  expect(names).toStrictEqual({});
});
