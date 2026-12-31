import { expect, test } from 'bun:test';
import { resolve } from 'node:path';
import content from '@vers/workshop/woods.json';
import { z } from 'zod';

function setupTest() {
  const cwd = resolve(import.meta.dir, '../../..');
  const input = { content, build: { level: 1 }, pool: 'woods', difficulty: 1 };

  const run = (command: string, flags: Array<string>, stdin = '') => {
    const result = Bun.spawnSync([process.execPath, 'workshop', 'fight', command, ...flags], {
      cwd,
      stdin: Buffer.from(stdin),
    });

    return {
      code: result.exitCode,
      stdout: result.stdout.toString(),
      stderr: result.stderr.toString(),
    };
  };

  return { run, input };
}

test.each([
  ['play', { fights: 100 }],
  ['compare', { fights: 100, secondBuild: { level: 2 } }],
  ['explain', { fight: 417 }],
] as const)('it reproduces fight %s from ran.input and content', (command, fields) => {
  const ctx = setupTest();

  const original = ctx.run(
    command,
    ['--input-file', '-'],
    JSON.stringify({ ...ctx.input, ...fields }),
  );

  const input = z.record(z.string(), z.unknown());
  const answer = z.object({ ran: z.object({ input }) }).parse(JSON.parse(original.stdout));

  const repeat = ctx.run(
    command,
    ['--input-file', '-'],
    JSON.stringify({ content, ...answer.ran.input }),
  );

  expect(repeat).toStrictEqual({ code: 0, stdout: original.stdout, stderr: original.stderr });
});

test.each([
  ['play', { pool: 'missing' }, 'POOL_UNKNOWN', { pools: ['woods'] }],
  [
    'explain',
    { activity: 'missing', fight: 0 },
    'ACTIVITY_UNKNOWN',
    { activities: ['map-fight', 'map-holdout'] },
  ],
  ['compare', {}, 'SIDES_EQUAL', undefined],
  ['play', { build: { level: 1, skills: [] } }, 'FIGHT_REFUSED', { reason: expect.any(String) }],
  [
    'play',
    { build: { level: 1, skills: [{ id: 'jab', damageMilli: 1, attackMs: 24 }] } },
    'FIGHT_REFUSED',
    { reason: expect.any(String) },
  ],
  [
    'play',
    {
      content: {
        ...content,
        encounter: {
          ...content.encounter,
          archetypes: content.encounter.archetypes.map((enemy) => ({
            ...enemy,
            lines: [{ stat: 'fight/life', amount: -15_000 }],
          })),
        },
      },
    },
    'FIGHT_REFUSED',
    { reason: expect.any(String) },
  ],
  [
    'play',
    { build: { level: 1, lines: [{ stat: 'fight/life', amount: -200_000 }] } },
    'FIGHT_REFUSED',
    { reason: expect.any(String) },
  ],
] as const)('it returns the refusal and data from %s with %j', (command, fields, code, data) => {
  const ctx = setupTest();

  const result = ctx.run(
    command,
    ['--input-file', '-'],
    JSON.stringify({ ...ctx.input, ...fields }),
  );

  expect(result.code).toBe(1);

  expect(
    JSON.parse(
      result.stderr
        .trim()
        .split('\n')
        .find((line) => line.startsWith('{')) ?? '',
    ),
  ).toMatchObject({ error: { code, ...(data && { data }) } });
});

test.each([
  { content: { ...content, contentVersion: '\uD800' } },
  { difficulty: 101 },
  { fights: 99 },
  { fights: 10_001 },
  { extra: true },
  { build: { level: 1, intoLevelPercent: 100 } },
  { build: { level: 1, lines: [{ stat: 'fight/missing', amount: 1 }] } },
  { content: { ...content, extra: true } },
  { content: { ...content, encounter: { ...content.encounter, ['__proto__']: { extra: 1 } } } },
])('it rejects invalid play input %j', (fields) => {
  const ctx = setupTest();

  expect(
    ctx.run('play', ['--input-file', '-'], JSON.stringify({ ...ctx.input, ...fields })).code,
  ).toBe(2);
});

test('it prints a table for a human', () => {
  const ctx = setupTest();

  const result = ctx.run('play', [
    '--human',
    '--content-file',
    'modules/workshop/woods.json',
    '--pool',
    'woods',
    '--difficulty',
    '1',
    '--build',
    '{"level":1}',
  ]);

  expect(result).toMatchObject({ code: 0, stdout: expect.stringContaining('wonPercent') });
});

test('it runs without git and leaves the commit unknown', () => {
  const ctx = setupTest();

  const result = Bun.spawnSync(
    [process.execPath, resolve(import.meta.dir, 'main.ts'), 'fight', 'play', '--input-file', '-'],
    {
      env: { PATH: '/nonexistent' },
      stdin: Buffer.from(JSON.stringify({ ...ctx.input, fights: 100 })),
    },
  );

  expect(result.exitCode).toBe(0);

  expect(JSON.parse(result.stdout.toString())).toMatchObject({
    ran: { commit: null, rulesHash: expect.any(String) },
  });
});
