import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

test('it reports every applicable check on a planted workspace', async () => {
  const root = mkdtempSync(join(tmpdir(), 'walls-cli-'));

  onTestFinished(() => {
    rmSync(root, { recursive: true, force: true });
  });

  const write = (path: string, content: string) => {
    const file = join(root, path);

    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
  };

  const feature = 'modules/solo/guild-and-market';
  const effect = 'modules/simulation/flame';
  const adapters = ['keys-saved', 'sqlite-browser', 'replay-trusting', 'link-worker', 'signer-yes'];

  write(
    'walls.json',
    JSON.stringify({
      core: ['modules/play'],
      old: [],
      outside: [],
      carried: [],
      types: {},
      offline: { adapters, values: { dayLimitMs: null } },
    }),
  );

  write(
    'tsconfig.foundation.json',
    JSON.stringify({ compilerOptions: { strict: true, types: [] }, include: ['modules'] }),
  );

  for (const folder of ['modules/play', 'modules/accounts', 'modules/device', feature, effect]) {
    write(`${folder}/package.json`, JSON.stringify({ name: `@vers/${folder.split('/').at(-1)}` }));
  }

  write('modules/device/src/index.ts', 'export type SavedAvatar={inventory:string}');
  write('modules/accounts/src/index.ts', 'export interface PageCalls{}');

  write(
    'modules/play/src/index.ts',
    "import type {Wire} from 'undeclared';export interface PlayerCalls { send:(input:{payload:{inventory:string}})=>void }",
  );

  write(
    `${feature}/src/index.ts`,
    "export function createGuildAndMarket(){return { id:'guild-and-market',figures:['another/figure'],faucetPerDay:[] }}",
  );

  write(`${feature}/src/contract.ts`, 'export const contract={}');
  write(`${effect}/src/index.ts`, 'export const flame=1;export const hidden=2;');
  mkdirSync(join(root, 'modules/online'), { recursive: true });
  mkdirSync(join(root, 'apps/web/src/features/stray'), { recursive: true });

  const child = Bun.spawn([process.execPath, join(import.meta.dir, '../bin/walls.ts')], {
    cwd: root,
    stderr: 'pipe',
  });

  const errors = await new Response(child.stderr).text();

  const code = await child.exited;

  expect(code).toBe(1);

  const checks = [...errors.matchAll(/check (?<number>\d+) —/gu)].map((match) => Number(match[1]));

  expect([...new Set(checks)].toSorted((left, right) => left - right)).toStrictEqual([
    1, 2, 3, 4, 5, 6, 7, 8, 13,
  ]);

  expect(errors).toContain('undeclared');
  expect(errors).toContain('payload');
});
