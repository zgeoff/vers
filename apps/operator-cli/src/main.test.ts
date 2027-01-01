import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import { exportPKCS8, generateKeyPair } from 'jose';

function setupTest() {
  const main = resolve(import.meta.dir, 'main.ts');

  const run = (flags: Array<string>, env: Record<string, string>) => {
    const result = Bun.spawnSync([process.execPath, main, ...flags], {
      env: { PATH: process.env['PATH'], ...env },
    });

    return {
      code: result.exitCode,
      stdout: result.stdout.toString(),
      stderr: result.stderr.toString(),
    };
  };

  return { run };
}

test('it exits with the code for "try again" when the game sends no reply', async () => {
  const ctx = setupTest();

  const pair = await generateKeyPair('EdDSA', { extractable: true });
  const key = await exportPKCS8(pair.privateKey);

  const result = ctx.run(['holds', 'list'], {
    WORKSHOP_GAME_URL: 'http://127.0.0.1:1',
    WORKSHOP_OPERATOR_KEY: key,
  });

  expect(result).toStrictEqual({
    code: 3,
    stdout: '',
    stderr: expect.stringContaining('game sent no reply'),
  });
});

test('it names the settings that are missing', () => {
  const ctx = setupTest();
  const result = ctx.run(['holds', 'list'], {});

  expect(result).toStrictEqual({
    code: 2,
    stdout: '',
    stderr: expect.stringContaining('WORKSHOP_OPERATOR_KEY'),
  });
});

test('it says what a hold means in its help, with no settings', () => {
  const ctx = setupTest();
  const result = ctx.run(['holds', 'list', '--help'], {});

  expect(result).toStrictEqual({
    code: 0,
    stdout: expect.stringContaining('point at the rules file'),
    stderr: '',
  });
});
