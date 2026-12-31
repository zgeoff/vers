import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLink, signServiceToken } from '@vers/caller';
import { main as startGameService } from '@vers/game';
import { main as startKeysService } from '@vers/keys';
import { createKeysClient } from '@vers/keys-http';
import { deriveCraftKey, deriveNodeKey, deriveStageKey } from '@vers/rolls';
import { createClientOptions, startListener } from '@vers/service-http';
import { openBunEngine } from '@vers/sqlite-bun';
import { startTestSigner } from '@vers/test-signer';
import { sendPlayerCall } from './calls/send-player-call';
import { playExampleFight } from './start-online-example';
import { startServices } from './start-services';

test('it asks accounts whether the session is live before it takes a sign-in number', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const settings = ctx.gameBoot.settings;

  const signer = await startTestSigner({
    clock: ctx.gameBoot.clock,
    port: 0,
    gameKeys: settings.publicKeys.services.game,
  });

  onTestFinished(signer.stop);

  const folder = mkdtempSync(join(tmpdir(), 'vers-session-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const game = await startGameService({
    ...ctx.gameBoot,
    settings: {
      ...settings,
      file: join(folder, 'game.db'),
      publicKeys: { ...settings.publicKeys, ...signer.publicKeys },
      urls: { ...settings.urls, ACCOUNTS_URL: signer.url },
    },
  });

  onTestFinished(game.stop);

  const token = await signer.createToken(signer.startSession('ada'), 'createSignInNumber');

  const target = { url: game.url.origin, token };

  const live = await sendPlayerCall(target, 'createSignInNumber');

  signer.startSession('ada');

  const ended = await sendPlayerCall(target, 'createSignInNumber', undefined, 401);

  await signer.stop();

  const missing = await sendPlayerCall(target, 'createSignInNumber', undefined, 503);

  expect([live, ended, missing]).toMatchObject([
    { signInNumber: expect.toBeNumber() },
    { code: 'UNAUTHORIZED' },
    { code: 'SERVICE_UNAVAILABLE' },
  ]);
});

test.each([
  { call: 'createSignInNumber', input: undefined, waitMs: 5000, status: 200 },
  { call: 'createSignInNumber', input: undefined, waitMs: 5001, status: 503 },
  {
    call: 'takeDevice',
    input: { deviceID: 'one', signInNumber: 1, histories: [] },
    waitMs: 5001,
    status: 503,
  },
  {
    call: 'leaveDevice',
    input: { deviceID: 'one', signInNumber: 1, keep: [] },
    waitMs: 5001,
    status: 503,
  },
  { call: 'deleteAvatar', input: { avatarID: 'a', name: 'Ada' }, waitMs: 5000, status: 404 },
  { call: 'deleteAvatar', input: { avatarID: 'a', name: 'Ada' }, waitMs: 5001, status: 503 },
] as const)('it answers $call with $status when accounts took $waitMs ms', async (row) => {
  let nowMs = 100_000;

  const ctx = await startServices({ now: () => nowMs });

  onTestFinished(ctx.stop);

  const settings = ctx.gameBoot.settings;

  const signer = await startTestSigner({
    clock: ctx.gameBoot.clock,
    port: 0,
    gameKeys: settings.publicKeys.services.game,
  });

  onTestFinished(signer.stop);

  const game = await startGameService({
    ...ctx.gameBoot,
    settings: {
      ...settings,
      publicKeys: { ...settings.publicKeys, ...signer.publicKeys },
      urls: { ...settings.urls, ACCOUNTS_URL: signer.url },
    },
    send: async (request: Request) => {
      const reply = await fetch(request);

      if (request.url.startsWith(signer.url)) {
        nowMs += row.waitMs;
      }

      return reply;
    },
  });

  onTestFinished(game.stop);

  const token = await signer.createToken(signer.startSession('ada'), row.call);

  await expect(
    sendPlayerCall({ url: game.url.origin, token }, row.call, row.input, row.status),
  ).toResolve();
});

test("it closes an avatar's ledger account when its player deletes it", async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const settings = ctx.gameBoot.settings;

  const signer = await startTestSigner({
    clock: ctx.gameBoot.clock,
    port: 0,
    gameKeys: settings.publicKeys.services.game,
  });

  onTestFinished(signer.stop);

  const folder = mkdtempSync(join(tmpdir(), 'vers-deletion-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const file = join(folder, 'game.db');

  const game = await startGameService({
    ...ctx.gameBoot,
    settings: {
      ...settings,
      file,
      publicKeys: { ...settings.publicKeys, ...signer.publicKeys },
      urls: { ...settings.urls, ACCOUNTS_URL: signer.url },
    },
  });

  onTestFinished(game.stop);

  const session = signer.startSession('ada');
  const url = game.url.origin;

  const createToken = await signer.createToken(session, 'play');
  const deleteToken = await signer.createToken(session, 'deleteAvatar');

  await sendPlayerCall({ url, token: createToken }, 'createAvatar', {
    name: 'Ada',
    way: 'trade',
    requestID: crypto.randomUUID(),
  });

  const engine = openBunEngine(file);

  onTestFinished(engine.close);

  const readAccounts = () =>
    engine.all('SELECT avatar_id AS avatarID, ended_at_ms AS endedAtMs FROM ledger_avatars', []);

  const [open] = readAccounts();

  await sendPlayerCall({ url, token: deleteToken }, 'deleteAvatar', {
    avatarID: open?.['avatarID'],
    name: 'Ada',
  });

  const ended = readAccounts();

  expect({ open, ended }).toStrictEqual({
    open: { avatarID: expect.toBeString(), endedAtMs: null },
    ended: [{ avatarID: open?.['avatarID'] ?? '', endedAtMs: 100_000 }],
  });
});

test('it signals replacement when a second game opens the same file', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const folder = mkdtempSync(join(tmpdir(), 'vers-replacement-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const boot = {
    ...ctx.gameBoot,
    settings: { ...ctx.gameBoot.settings, file: join(folder, 'game.db') },
  };

  const first = await startGameService(boot);

  onTestFinished(first.stop);

  const next = await startGameService(boot);

  onTestFinished(next.stop);

  await expect(first.replaced).resolves.toBeUndefined();
}, 1500);

test('it starts four independent listeners and web in one process on one clock', async () => {
  const services = await startServices({ now: () => 123 });

  onTestFinished(services.stop);

  const health = await Promise.all(
    services.urls.map(async (url) => {
      const response = await fetch(new URL('/health', url));

      return response.json();
    }),
  );

  expect(health).toStrictEqual([
    ...['features', 'game', 'keys', 'replay'].map((service) => ({
      service,
      release: 'test',
      startedAtMs: 123,
    })),
    { service: 'web', ok: true, commit: 'test', release: 'test', startedAtMs: 123 },
  ]);
});

test('it limits the service token to its intended listener and permitted calls', async () => {
  const services = await startServices({ now: () => 100_000 });

  onTestFinished(services.stop);

  const token = await signServiceToken({
    from: 'game',
    to: 'keys',
    nowMs: 100_000,
    privateKey: services.privateKey,
  });

  const results = [];

  for (const [index, path] of [
    [2, '/services/readStageKey'],
    [2, '/services/readSession'],
    [3, '/services/play'],
    [1, '/players/deliver'],
    [4, '/api/keys/readStageKey'],
    [4, '/api/game/services/readStageKey'],
  ] as const) {
    const response = await fetch(new URL(path, services.urls[index]), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    });

    results.push(response.status);
  }

  expect(results).toStrictEqual([400, 403, 401, 401, 404, 401]);
});

test('it opens the file, then starts the loops, then listens', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  expect(ctx.stages).toStrictEqual(['file', 'loops', 'link']);
});

test('it refuses an invalid stage subject without retrying it as an unavailable key', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const keys = createKeysClient(createClientOptions(ctx.gameBoot, 'keys'));

  await expect(keys.readStageKey('ada', 'closing')).rejects.toThrow(
    'keys refused readStageKey (400)',
  );
});

test('it reports unknown when keys is offline', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const keys = createKeysClient(createClientOptions(ctx.gameBoot, 'keys'));

  await ctx.stop();

  const answer = await keys.readNodeKey('ada', 'node');

  expect(answer).toStrictEqual({ kind: 'unknown' });
});

test('it refuses a signed features caller at the keys service', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const settings = ctx.gameBoot.settings;
  const services = settings.publicKeys.services;

  const keys = await startKeysService({
    clock: ctx.gameBoot.clock,
    hostname: '127.0.0.1',
    settings: {
      service: 'keys',
      port: 0,
      release: 'test',
      root: ctx.root,
      file: ':memory:',
      threads: 1,
      fightsAtOnce: 1,
      urls: {},
      publicKeys: { ...settings.publicKeys, services: { ...services, features: services.game } },
    },
  });

  onTestFinished(keys.stop);

  const options = createClientOptions(
    {
      ...ctx.gameBoot,
      settings: { ...settings, service: 'features', urls: { KEYS_URL: keys.url.origin } },
    },
    'keys',
  );

  const client = createKeysClient(options);

  await expect(client.readNodeKey('ada', 'node')).rejects.toThrow('keys refused readNodeKey (403)');
});

test.each([
  { call: 'readStageKey', subject: 'b'.repeat(64), derive: deriveStageKey },
  { call: 'readCraftKey', subject: `${'c'.repeat(64)}:0:blade`, derive: deriveCraftKey },
  { call: 'readNodeKey', subject: 'node-1', derive: deriveNodeKey },
] as const)('it returns the derived bytes through $call', async (row) => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const keys = createKeysClient(createClientOptions(ctx.gameBoot, 'keys'));

  const answer = await keys[row.call]('ada', row.subject);

  expect(answer).toStrictEqual({
    kind: 'key',
    key: row.derive(ctx.root, 'ada', row.subject),
  });
});

test('it stops the watchdog before closing the file when binding the port fails', async () => {
  const ctx = await startServices({ now: () => 100 });

  onTestFinished(ctx.stop);

  const events: Array<string> = [];

  const file = {
    close: () => {
      events.push('file');
    },
  };

  const active = ctx.urls.at(1);

  if (!active) {
    throw new Error('Missing game listener');
  }

  const boot = {
    ...ctx.gameBoot,
    settings: { ...ctx.gameBoot.settings, port: Number(active.port) },
    startWatchdog: () => () => {
      events.push('watchdog');
    },
  };

  await expect(startListener(boot, (link) => openLink(link, {}, file), file)).rejects.toThrow();

  expect(events).toStrictEqual(['watchdog', 'file']);
});

test('it plays each fight once while keeping drop-0 through empty and later drops', async () => {
  const drops = [null, 'first', null, 'later'];
  const fight = () => Promise.resolve(drops.shift() ?? null);
  let first: string | null = null;

  for (const expected of [null, 'first', 'first', 'first']) {
    first = await playExampleFight(first, fight);

    expect(first).toBe(expected);
  }

  expect(drops).toHaveLength(0);
});
