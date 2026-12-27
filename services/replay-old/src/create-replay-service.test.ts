import { expect, mock, onTestFinished, spyOn, test } from 'bun:test';
import { createContentVersion } from '@vers/content-registry';
import { createMockContentDocument } from '@vers/contract-activity/test-utils';
import { buildStateFromSeed } from '@vers/game-utils';
import { createAnonymousViewer, createTestDB } from '@vers/service-test-utils/bun';
import { updateEnv, waitFor } from '@zgeoff/testing';
import { createReplayService } from './create-replay-service';
import { readReplayProgress } from './queue/read-replay-progress';
import { seedAppendedCheckpoints } from './test-utils/seed-appended-checkpoints';
import { seedHonestActivity } from './test-utils/seed-honest-activity';

test('it boots from env.SIM_ENGINE_HASH', async () => {
  const service = await createReplayService();

  onTestFinished(() => service.stop());

  expect(service.env.SIM_ENGINE_HASH).toBe('test-engine-hash');
});

test('it resolves the private key from env.SERVICE_AUTH_PRIVATE_KEY before returning', async () => {
  const service = await createReplayService();

  onTestFinished(() => service.stop());

  expect(service.resources.privateKey.type).toBe('private');
});

test('it exposes the injected db for the worker to share with the router', async () => {
  await using ctx = await createTestDB();

  const service = await createReplayService({ db: ctx.db });

  expect(service.resources.db).toBe(ctx.db);
});

test('it stops serving, destroys the db it built and exits 0 on SIGTERM', async () => {
  const exit = mock((_code: number) => {});

  const service = await createReplayService();

  onTestFinished(() => service.stop());

  const destroy = spyOn(service.resources.db, 'destroy');

  service.serve({ exit, port: 0 });
  process.emit('SIGTERM');

  await waitFor(() => {
    expect(exit).toHaveBeenCalledExactlyOnceWith(0);
  });

  expect(destroy).toHaveBeenCalledOnce();
});

test('it fails to boot on a malformed private key, before any listen', async () => {
  updateEnv('SERVICE_AUTH_PRIVATE_KEY', 'not-a-valid-pkcs8-key');

  await expect(createReplayService()).toReject();
});

test('it never destroys an injected db when stopped', async () => {
  await using ctx = await createTestDB();

  const service = await createReplayService({ db: ctx.db });

  const destroy = spyOn(ctx.db, 'destroy');

  await service.stop();

  expect(destroy).not.toHaveBeenCalled();
});

test('it drains a claimable chain through the same deps the wake procedure closes over', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  await createContentVersion(ctx.db, createMockContentDocument({ contentVersion: '2' }));

  const service = await createReplayService({ db: ctx.db });

  await seedHonestActivity(ctx, {
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const drained = await service.drain('boot');

  expect(drained).toBe(1);
});

test('it drains a claimable chain after the cache clears a driver the previous drain held', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  await createContentVersion(ctx.db, createMockContentDocument({ contentVersion: '2' }));

  const service = await createReplayService({ db: ctx.db });

  const fixture = await seedHonestActivity(ctx, {
    appendedHead: (total) => Math.max(1, Math.floor(total / 2)),
    duration: 80_000,
    seed: buildStateFromSeed(3_047_525_658),
  });

  const totalCheckpoints = fixture.checkpoints.length;
  const firstBatchCount = fixture.activity.appendedHead;

  expect(firstBatchCount).toBeLessThan(totalCheckpoints);

  const firstDrained = await service.drain('boot');

  expect(firstDrained).toBe(1);

  service.resources.cache.stopAll();

  await seedAppendedCheckpoints(ctx, {
    activityID: fixture.activity.id,
    avatarID: fixture.activity.avatarId,
    checkpoints: fixture.checkpoints.slice(firstBatchCount),
  });

  const secondDrained = await service.drain('boot');

  expect(secondDrained).toBe(1);

  const updated = await readReplayProgress(ctx.db, fixture.activity.id);

  expect(updated).toStrictEqual({
    appendedHead: totalCheckpoints,
    replayAttempts: 0,
    replayBackoffs: 0,
    replayBackoffUntil: null,
    settledXP: expect.any(Number),
    verifiedAt: expect.toBeValidDate(),
    verifiedHead: totalCheckpoints,
  });
});

test('it accepts a call from service-activity', async () => {
  await using ctx = await createTestDB({ isolation: 'schema' });

  const service = await createReplayService({ db: ctx.db });

  const viewer = await createAnonymousViewer({
    audience: 'service-replay',
    issuer: 'service-activity',
  });

  const response = await service.app.handle(
    new Request('http://test.local/rpc/wake', {
      body: JSON.stringify({ json: {} }),
      headers: { authorization: `Bearer ${viewer.token}`, 'content-type': 'application/json' },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(200);
});

test('it rejects a call from app-web with 403', async () => {
  const service = await createReplayService();
  const viewer = await createAnonymousViewer({ audience: 'service-replay', issuer: 'app-web' });

  const response = await service.app.handle(
    new Request('http://test.local/rpc/wake', {
      headers: { authorization: `Bearer ${viewer.token}` },
      method: 'POST',
    }),
  );

  expect(response.status).toBe(403);
});
