import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import content from '@vers/play/starting-content.json';
import { createLiveGameStubs } from '@vers/scripts/test-utils/create-live-game-stubs';
import { updateEnv } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { exportPKCS8, generateKeyPair } from 'jose';
import { z } from 'zod';

function setupTest() {
  const cwd = resolve(import.meta.dir, '../../..');
  const input = { content, build: { level: 1 }, pool: 'woods', difficulty: 1 };
  const folder = mkdtempSync(join(tmpdir(), 'vers-workshop-cli-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const runGroup = (group: string, command: string, flags: Array<string>, stdin = '') => {
    const result = Bun.spawnSync([process.execPath, 'workshop', group, command, ...flags], {
      cwd,
      env: { ...process.env, WORKSHOP_FOLDER: folder },
      stdin: Buffer.from(stdin),
    });

    return {
      code: result.exitCode,
      stdout: result.stdout.toString(),
      stderr: result.stderr.toString(),
    };
  };

  const run = (command: string, flags: Array<string>, stdin?: string) =>
    runGroup('fight', command, flags, stdin);

  return { run, runGroup, input };
}

test('it opens a saved draft in a later command', () => {
  const ctx = setupTest();

  const saved = ctx.runGroup(
    'draft',
    'save',
    ['--name', 'harder-wolves', '--content-file', '-'],
    JSON.stringify(content),
  );

  const read = ctx.runGroup('draft', 'read', ['--name', 'harder-wolves']);

  expect([saved.code, read.code]).toStrictEqual([0, 0]);
  expect(JSON.parse(read.stdout)).toStrictEqual(content);
});

test('it publishes an edited file as the next version', () => {
  const ctx = setupTest();
  const [vest, ...others] = content.counted;
  const counted = [{ ...vest, title: 'Sharp claw' }, ...others];

  // the check plays each stage of each activity, and one is enough here
  const [first] = content.activities;
  const activities = [{ ...first, stages: first?.stages.slice(0, 1) }];
  const edited = { ...content, counted, activities };

  const published = ctx.runGroup(
    'content',
    'publish',
    ['--content-file', '-'],
    JSON.stringify(edited),
  );

  const answer: unknown = JSON.parse(published.stdout);

  expect({ code: published.code, answer }).toStrictEqual({
    code: 0,
    answer: { game: 'the game on this computer', version: '2' },
  });
});

test('it refuses to publish a file of an older version and names the live one', () => {
  const ctx = setupTest();
  const older = { ...content, contentVersion: '0' };

  const refused = ctx.runGroup(
    'content',
    'publish',
    ['--content-file', '-'],
    JSON.stringify(older),
  );

  expect(refused.code).toBe(1);
  expect(refused.stderr).toContain('"code":"CONTENT_STALE"');
  expect(refused.stderr).toContain('"live":"1"');
});

test.each([
  {
    group: 'fight',
    command: 'sweep',
    input: {
      content,
      build: { level: 1 },
      pool: 'woods',
      difficulty: 1,
      change: { path: 'build.levels', from: 1, to: 2, steps: 2 },
    },
    refusal: {
      code: 'CHANGE_UNKNOWN',
      data: { paths: expect.toIncludeAllMembers(['build.level']) },
    },
  },
  {
    group: 'draft',
    command: 'read',
    input: { name: 'missing' },
    refusal: { code: 'DRAFT_UNKNOWN', data: { drafts: [] } },
  },
  {
    group: 'draft',
    command: 'remove',
    input: { name: 'missing' },
    refusal: { code: 'DRAFT_UNKNOWN', data: { drafts: [] } },
  },
  {
    group: 'content',
    command: 'pull',
    input: { contentVersion: '7' },
    refusal: { code: 'VERSION_UNKNOWN', data: { live: '1' } },
  },
  {
    group: 'content',
    command: 'publish',
    input: { content: { ...content, activities: [] } },
    refusal: {
      code: 'CONTENT_BROKEN',
      data: { failures: [{ where: null, reason: expect.stringContaining('no activities') }] },
    },
  },
])('it returns the refusal and data from $group $command', (row) => {
  const ctx = setupTest();
  const flags = ['--input-file', '-'];
  const result = ctx.runGroup(row.group, row.command, flags, JSON.stringify(row.input));
  const line = result.stderr.split('\n').find((text) => text.startsWith('{'));

  expect(result.code).toBe(1);
  expect(JSON.parse(line ?? '')).toMatchObject({ error: row.refusal });
});

test.each([
  ['play', { fights: 100 }],
  ['sweep', { fights: 100, change: { path: 'build.level', from: 1, to: 3, steps: 3 } }],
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
  ['play', { stage: 4 }, 'STAGE_UNKNOWN', { stages: 3 }],
  ['compare', {}, 'SIDES_EQUAL', undefined],
  ['play', { build: { level: 1, skills: [] } }, 'FIGHT_REFUSED', { reason: expect.any(String) }],
  [
    'play',
    { build: { level: 1, skills: [{ id: 'jab', leastMilli: 1, mostMilli: 1, attackMs: 24 }] } },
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
            lines: [{ stat: 'fight/life', amount: -1000 * enemy.baseLife }],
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
  { build: { level: 1, worn: { weapon: { base: 'missing' } } } },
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
    'modules/play/starting-content.json',
    '--pool',
    'woods',
    '--difficulty',
    '1',
    '--build',
    '{"level":1}',
  ]);

  expect(result).toMatchObject({ code: 0, stdout: expect.stringContaining('wonPercent') });
});

test('it opens the live game with --live, and exits with the code for "try again" when it can\'t', () => {
  const ctx = setupTest();
  const programs = createTempDir('programs').path;
  const op = createStubBin(programs, 'op', { answers: [{ args: [], exitCode: 1 }] });

  createStubBin(programs, 'flyctl');
  updateEnv('PATH', `${programs}:${process.env['PATH'] ?? ''}`);

  const result = ctx.runGroup('content', 'pull', ['--live']);

  expect(result).toStrictEqual({
    code: 3,
    stdout: '',
    stderr: expect.stringContaining('Sign in with op'),
  });

  expect(op.readCalls()).toBeArrayOfSize(1);
});

test('it answers from the live game, signs the call and closes the proxy', async () => {
  const programs = createTempDir('programs').path;

  const pair = await generateKeyPair('EdDSA', { extractable: true });

  const calls = new Array<string>();

  const game = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) => {
      if (new URL(request.url).pathname === '/health') {
        return Response.json({ service: 'game' });
      }

      calls.push(request.headers.get('authorization') ?? '');

      return Response.json({
        json: { number: 4, fileHash: 'a'.repeat(64), contentVersion: '7' },
      });
    },
  });

  onTestFinished(() => game.stop(true));

  createLiveGameStubs(programs, {
    url: game.url.href,
    operatorKey: await exportPKCS8(pair.privateKey),
  });

  const child = Bun.spawn(
    [process.execPath, resolve(import.meta.dir, 'main.ts'), 'content', 'status', '--live'],
    {
      env: { ...process.env, PATH: `${programs}:${process.env['PATH'] ?? ''}` },
      stdout: 'pipe',
      stderr: 'pipe',
    },
  );

  // stderr ends only once the proxy, which writes there too, has ended
  const [stdout, stderr, code] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);

  const answer: unknown = JSON.parse(stdout);

  expect({ code, answer }).toStrictEqual({
    code: 0,
    answer: { game: 'the live game', contentVersion: '7' },
  });

  expect(stderr).toContain('Reaching the live game.');
  expect(calls).toStrictEqual([expect.stringMatching(/^Bearer /u)]);
});

test('it pulls from the game on this computer, and says so apart from the file', () => {
  const ctx = setupTest();
  const result = ctx.runGroup('content', 'pull', []);

  expect(JSON.parse(result.stdout)).toStrictEqual(content);
  expect(result.stderr).toContain('Reaching the game on this computer.');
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
