import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openLink, signServiceToken, unbuilt } from '@vers/caller';
import { createPeerCall, createServiceRequest, startListener } from '@vers/link-http';
import { deriveCraftKey, deriveNodeKey, deriveStageKey } from '@vers/rolls';
import { main as startGameService } from '@vers/service-game';
import { main as startKeysService } from '@vers/service-keys';
import { startTestSigner } from '@vers/test-signer';
import { playExampleFight } from './start-online-example';
import { startServices } from './start-services';

test('it keeps a sale pending after a lost or unsupported completion reply', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const settings = ctx.gameBoot.settings;
  const services = settings.publicKeys.services;
  const publicKeys = { ...settings.publicKeys, services: { ...services, features: services.game } };

  const game = await startListener(
    { ...ctx.gameBoot, settings: { ...settings, publicKeys } },
    (link) =>
      openLink(link, {
        services: {
          openLedger: unbuilt,
          openAvatarLedger: unbuilt,
          readCompletion: (feature: string, avatarID: string, key: string) =>
            Promise.resolve({
              kind: 'absent',
              invalid: key === 'old' ? [feature, avatarID] : undefined,
            }),
        },
      }),
  );

  const boot = {
    ...ctx.gameBoot,
    settings: { ...settings, service: 'features' as const, urls: { GAME_URL: game.url.origin } },
  };

  const read = createPeerCall(boot, 'game', 'readCompletion');

  try {
    await expect(read('trial', 'a', 'new')).resolves.toStrictEqual({ kind: 'absent' });
    await expect(read('trial', 'a', 'old')).resolves.toStrictEqual({ kind: 'unknown' });
    await expect(read('trial', 'a', '')).rejects.toThrow('game refused readCompletion (400)');

    for (const args of [
      ['trial', 'transaction'],
      ['trial', 'readItems', 'drop'],
    ]) {
      const request = await createServiceRequest(boot, 'game', 'openLedger', args);
      const response = await fetch(request);

      expect(response.status).toBe(400);
    }
  } finally {
    await game.stop();
  }

  await expect(read('trial', 'a', 'new')).resolves.toStrictEqual({ kind: 'unknown' });
});

test('it distinguishes an absent avatar from a game that cannot reply', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const settings = ctx.gameBoot.settings;

  const game = await startListener(
    {
      ...ctx.gameBoot,
      settings: {
        ...settings,
        publicKeys: {
          ...settings.publicKeys,
          services: {
            ...settings.publicKeys.services,
            accounts: settings.publicKeys.services.game,
          },
        },
      },
    },
    (link) =>
      openLink(link, {
        services: {
          readAccountID: (id: string) => {
            const answer = id === 'a' ? { kind: 'found', accountID: 'ada' } : { kind: 'not-found' };

            return Promise.resolve(answer);
          },
        },
      }),
  );

  const readAccountID = createPeerCall(
    {
      ...ctx.gameBoot,
      settings: { ...settings, service: 'accounts', urls: { GAME_URL: game.url.origin } },
    },
    'game',
    'readAccountID',
  );

  try {
    await expect(readAccountID('a')).resolves.toStrictEqual({ kind: 'found', accountID: 'ada' });
    await expect(readAccountID('b')).resolves.toStrictEqual({ kind: 'not-found' });
  } finally {
    await game.stop();
  }

  await expect(readAccountID('a')).resolves.toStrictEqual({ kind: 'unknown' });
});

test.each([
  { name: 'createSignInNumber', args: [] },
  { name: 'takeDevice', args: [{ deviceID: 'first', signInNumber: 1, histories: [] }] },
  { name: 'deleteAvatar', args: [{ avatarID: 'a', name: 'Ada' }] },
])('it checks the live session on $name before dispatch', async (row) => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const signer = await startTestSigner({
    clock: ctx.gameBoot.clock,
    port: 0,
    gameKeys: ctx.gameBoot.settings.publicKeys.services.game,
  });

  onTestFinished(signer.stop);

  const session = signer.startSession('ada');

  const token = await signer.createToken(session);

  const settings = ctx.gameBoot.settings;

  const game = await startListener(
    {
      ...ctx.gameBoot,
      settings: {
        ...settings,
        publicKeys: { ...settings.publicKeys, ...signer.publicKeys },
        urls: { ...settings.urls, ACCOUNTS_URL: signer.url },
      },
    },
    (link) =>
      openLink(link, { players: { [row.name]: (player: unknown) => Promise.resolve(player) } }),
  );

  onTestFinished(game.stop);

  const send = () =>
    fetch(new URL(`/players/${row.name}`, game.url), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
      body: JSON.stringify(row.args),
    });

  const live = await send();
  const player: unknown = await live.json();

  signer.startSession('ada');

  const ended = await send();

  await signer.stop();

  const missing = await send();

  expect({ player, live: live.status, ended: ended.status, missing: missing.status }).toStrictEqual(
    { player: session, live: 200, ended: 401, missing: 503 },
  );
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

test('it starts five independent listeners and web in one process on one clock', async () => {
  const services = await startServices({ now: () => 123 });

  onTestFinished(services.stop);

  const health = await Promise.all(
    services.urls.map(async (url) => {
      const response = await fetch(new URL('/health', url));

      return response.json();
    }),
  );

  expect(health).toStrictEqual([
    ...['accounts', 'features', 'game', 'keys', 'replay'].map((service) => ({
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
    [3, '/services/readStageKey'],
    [3, '/services/readSession'],
    [4, '/services/play'],
    [2, '/players/deliver'],
    [5, '/api/keys/readStageKey'],
    [5, '/api/game/services/readStageKey'],
  ] as const) {
    const response = await fetch(new URL(path, services.urls[index]), {
      method: 'POST',
      headers: { authorization: `Bearer ${token}` },
    });

    results.push(response.status);
  }

  expect(results).toStrictEqual([400, 403, 401, 401, 404, 401]);
});

test('it uses the configured peer and signing key on an outbound service call', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const request = await createServiceRequest(ctx.gameBoot, 'keys', 'readStageKey', [
    'avatar',
    'a'.repeat(64),
  ]);

  const answer = await fetch(request);

  expect(request.headers.get('traceparent')).toMatch(/^00-[a-f0-9]{32}-[a-f0-9]{16}-01$/u);
  expect(answer.status).toBe(200);

  const body: unknown = await answer.json();

  const key = deriveStageKey(ctx.root, 'avatar', 'a'.repeat(64));

  expect(body).toStrictEqual({
    kind: 'key',
    key: Buffer.from(key).toString('hex'),
  });

  expect(ctx.stages).toStrictEqual(['file', 'loops', 'link']);
});

test('it refuses an invalid stage subject without retrying it as an unavailable key', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const readStageKey = createPeerCall(ctx.gameBoot, 'keys', 'readStageKey');

  await expect(readStageKey('ada', 'closing')).rejects.toThrow(/400/u);
});

test('it reports unknown when keys is offline', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const readNodeKey = createPeerCall(ctx.gameBoot, 'keys', 'readNodeKey');

  await ctx.stop();

  const answer = await readNodeKey('ada', 'node');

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

  const request = await createServiceRequest(
    {
      ...ctx.gameBoot,
      settings: { ...settings, service: 'features', urls: { KEYS_URL: keys.url.origin } },
    },
    'keys',
    'readNodeKey',
    ['ada', 'node'],
  );

  const answer = await fetch(request);

  expect(answer.status).toBe(403);
});

test.each([
  { call: 'readStageKey', subject: 'b'.repeat(64), derive: deriveStageKey },
  { call: 'readCraftKey', subject: `${'c'.repeat(64)}:0:blade`, derive: deriveCraftKey },
  { call: 'readNodeKey', subject: 'node-1', derive: deriveNodeKey },
] as const)('it returns the derived bytes through $call', async (row) => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const readKey = createPeerCall(ctx.gameBoot, 'keys', row.call);

  const answer = await readKey('ada', row.subject);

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

  const active = ctx.urls.at(2);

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
