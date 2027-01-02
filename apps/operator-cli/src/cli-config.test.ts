import { expect, test } from 'bun:test';
import { createRouterClient } from '@orpc/server';
import type { ToolCalls } from '@vers/play/contract';
import { buildCLISnapshot, runContractCLI } from '@zgeoff/orpc-cli';
import { cliConfig } from './cli-config';
import { createOperatorRouter } from './create-operator-router';

function setupTest() {
  const calls: Array<unknown> = [];

  const hold = {
    avatarID: 'sage',
    entryID: 'close',
    entryKind: 'close-stage',
    version: 8,
    othersOnVersion: 0,
    differences: [{ path: 'core.xp', proved: 45, sent: 46 }],
    heldSinceMs: 0,
    waitingEntries: 2,
  };

  const holds: ToolCalls['holds'] = {
    list: () => Promise.resolve({ holds: [hold] }),
    retry: (input) => {
      calls.push(input);

      if ('version' in input) {
        const held = [{ avatarID: 'sage', version: 8 }];

        return Promise.resolve({ kind: 'not-held', held });
      }

      return Promise.resolve({ kind: 'retried', retried: [input.avatar] });
    },
  };

  // 30 fights on each of two pages
  const fights: ToolCalls['fights'] = {
    list: (input) => {
      const isFirst = input.afterID === null;

      const page = Array.from({ length: 30 }, (_, index) => ({
        entryID: `${String(isFirst)}-${index}`,
        avatarID: 'sage',
        end: isFirst ? ('ended' as const) : ('left' as const),
      }));

      return Promise.resolve({ fights: page, nextID: isFirst ? 'ended-29' : null });
    },
  };

  const run = async (...argv: Array<string>) => {
    let stdout = '';
    let stderr = '';

    const code = await runContractCLI({
      ...cliConfig,
      client: createRouterClient(createOperatorRouter(() => Promise.resolve({ fights, holds }))),
      argv,
      version: '0',
      io: {
        readTextFile: () => Promise.reject(new Error('Unexpected call')),
        writeStdout: (text) => {
          stdout += text;
        },
        writeStderr: (text) => {
          stderr += text;
        },
      },
    });

    return { code, stdout, stderr };
  };

  return { run, calls, hold };
}

test('it matches the committed command snapshot', async () => {
  const committed = await Bun.file(new URL('../cli.json', import.meta.url)).text();

  expect(
    JSON.parse(buildCLISnapshot(cliConfig)),
    'run bun run --cwd apps/operator-cli snapshot',
  ).toStrictEqual(JSON.parse(committed));
});

test('it lists the held avatars as JSON', async () => {
  const ctx = setupTest();

  const listed = await ctx.run('holds', 'list');

  expect(JSON.parse(listed.stdout)).toStrictEqual({ holds: [ctx.hold] });
});

test('it lists the held avatars in a table for a person', async () => {
  const ctx = setupTest();

  const listed = await ctx.run('holds', 'list', '--human');

  expect(listed.stdout.trim().split('\n')).toStrictEqual([
    'Avatar  Version  Others on it  Held since                Waiting  Entry        Differs',
    'sage    8        0             1970-01-01T00:00:00.000Z  2        close-stage  core.xp proved 45, sent 46',
  ]);
});

test('it shows no control character that a device put in its play', async () => {
  const ctx = setupTest();

  ctx.hold.entryKind = 'close\n\u{1B}[2J\u{202E}';

  const listed = await ctx.run('holds', 'list', '--human');

  expect(listed.stdout.trim().split('\n')).toStrictEqual([
    'Avatar  Version  Others on it  Held since                Waiting  Entry        Differs',
    'sage    8        0             1970-01-01T00:00:00.000Z  2        close??[2J?  core.xp proved 45, sent 46',
  ]);
});

test('it ranks the avatars over every page of fights as JSON', async () => {
  const ctx = setupTest();

  const ranked = await ctx.run('fights', 'rank-leavers');

  expect(JSON.parse(ranked.stdout)).toStrictEqual({
    avatars: [{ avatarID: 'sage', fights: 60, abandoned: 30, share: 0.5 }],
    shareOfAll: 0.5,
    leftOut: 0,
  });
});

test('it ranks the avatars in a table for a person, beside the share of all', async () => {
  const ctx = setupTest();

  const ranked = await ctx.run('fights', 'rank-leavers', '--human');

  expect(ranked.stdout.trim().split('\n')).toStrictEqual([
    'Avatar  Abandoned  All avatars  Fights',
    'sage    50.0%      50.0%        60',
    'Left out, with under 50 fights: 0',
  ]);
});

test('it retries one avatar', async () => {
  const ctx = setupTest();

  const retried = await ctx.run('holds', 'retry', '--avatar', 'sage');

  expect({ ...retried, calls: ctx.calls }).toStrictEqual({
    code: 0,
    stdout: '{"retried":["sage"]}\n',
    stderr: '',
    calls: [{ avatar: 'sage' }],
  });
});

test('it refuses a version that no avatar is held on, and names the held ones', async () => {
  const ctx = setupTest();

  const refused = await ctx.run('holds', 'retry', '--rules-version', '7');

  const answer: unknown = JSON.parse(refused.stderr);

  expect({ code: refused.code, answer }).toMatchObject({
    code: 1,
    answer: {
      error: { code: 'NOT_HELD', data: { held: [{ avatarID: 'sage', version: 8 }] } },
    },
  });
});

test.each([
  { name: 'neither', flags: [] },
  { name: 'both', flags: ['--avatar', 'sage', '--rules-version', '8'] },
])('it refuses a retry that names $name an avatar and a version', async (row) => {
  const ctx = setupTest();

  const refused = await ctx.run('holds', 'retry', ...row.flags);

  expect({ code: refused.code, calls: ctx.calls }).toStrictEqual({ code: 2, calls: [] });
});
