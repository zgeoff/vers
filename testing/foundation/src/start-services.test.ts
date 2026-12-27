import { expect, onTestFinished, test } from 'bun:test';
import { openLink, signServiceToken } from '@vers/caller';
import { createServiceRequest, startListener } from '@vers/link-http';
import { startServices } from './start-services';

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

  expect(results).toStrictEqual([500, 403, 401, 401, 404, 401]);
});

test('it uses the configured peer and signing key on an outbound service call', async () => {
  const ctx = await startServices({ now: () => 100_000 });

  onTestFinished(ctx.stop);

  const request = await createServiceRequest(ctx.gameBoot, 'keys', 'readStageKey', [
    'avatar',
    'closing',
  ]);

  const answer = await fetch(request);

  expect(answer.status).toBe(500);
  expect(ctx.stages).toStrictEqual(['file', 'loops', 'link']);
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
