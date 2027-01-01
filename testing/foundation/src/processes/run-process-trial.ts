import assert from 'node:assert/strict';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import type { FightToReplay, Proof } from '@vers/play';
import { createReplayClient } from '@vers/replay-http';
import { createClientOptions, createServiceRequest } from '@vers/service-http';
import { statNames } from '@vers/stats/names';
import { checkGame } from '../check-game';
import { checkTools } from '../tools/check-tools';
import { startProcesses } from './start-processes';

export async function runProcessTrial(fight: FightToReplay, expected: Proof) {
  const started: Array<{ pid: number; url: string }> = [];

  const services = await startProcesses(
    (child) => {
      started.push(child);
    },
    { generation: 2 },
  );

  try {
    assert.equal(new Set(started.map((child) => child.pid)).size, 4);
    assert.equal(new Set(started.map((child) => child.url)).size, 4);
    assert.ok(started.every((child) => child.pid !== process.pid));
    assert.ok(started.every((child) => new URL(child.url).hostname === '127.0.0.1'));

    const file = services.gameBoot.settings.file;

    assert.equal(file, join(services.directory, 'game.db'));
    assert.ok(statSync(join(services.directory, 'features.db')).isFile());

    await checkGame(services, fight.rulesFile.hash);

    const previous = services.current('game');
    const before = statSync(file);

    await services.kill('game');

    await checkStopped([services.current('game')]);

    await services.restart('game');

    assert.notEqual(services.current('game').pid, previous.pid);
    assert.equal(services.current('game').url, previous.url);
    assert.equal(statSync(file).ino, before.ino);
    assert.ok(before.size > 0);

    const wrongCaller = await createServiceRequest(services.featuresBoot, 'game', 'addVersion', []);
    const wrongCallerResponse = await fetch(wrongCaller);

    assert.equal(wrongCallerResponse.status, 403);

    const expired = await createServiceRequest(
      { ...services.gameBoot, clock: { now: () => Date.now() - 120_000 } },
      'replay',
      'play',
      [],
    );

    const expiredResponse = await fetch(expired);

    assert.equal(expiredResponse.status, 401);

    const keysRequest = await createServiceRequest(services.gameBoot, 'keys', 'readStageKey', []);

    const replayURL = new URL('/services/play', services.current('replay').url);

    const wrongAudience = await fetch(replayURL, {
      method: 'POST',
      headers: keysRequest.headers,
      redirect: 'error',
      signal: AbortSignal.timeout(2000),
    });

    assert.equal(wrongAudience.status, 401);

    const options = createClientOptions(services.gameBoot, 'replay');
    const replay = createReplayClient(options, statNames);

    const initial = await replay.play(fight);

    assert.deepEqual(initial, expected);

    await services.kill('replay');

    const unavailable = await replay.play(fight);

    assert.deepEqual(unavailable, { kind: 'unknown' });

    await services.checkHealth('game');
    await services.restart('replay');
    await services.checkHealth('replay');

    const recovered = await replay.play(fight);

    assert.deepEqual(recovered, expected);

    const denied = await createServiceRequest(services.gameBoot, 'replay', 'readStageKey', []);
    const deniedResponse = await fetch(denied);

    assert.equal(deniedResponse.status, 403);

    await checkTools(services);
  } finally {
    await services.stop();
  }

  await checkStopped(started);

  assert.ok(!existsSync(services.directory));

  const partial: Array<{ pid: number; url: string; directory: string }> = [];

  await assert.rejects(
    startProcesses((child) => {
      partial.push(child);

      if (child.service === 'replay') {
        mkdirSync(join(child.directory, 'game.db'));
      }
    }),
    /game exited/u,
  );

  assert.equal(partial.length, 2);

  await checkStopped(partial);

  assert.ok(partial.every((child) => !existsSync(child.directory)));
  console.log('Four processes, game restart, service auth, replay outage and cleanup passed');
}

async function checkStopped(children: ReadonlyArray<{ pid: number; url: string }>) {
  for (const child of children) {
    assert.throws(() => process.kill(child.pid, 0), { code: 'ESRCH' });

    await assert.rejects(
      fetch(child.url, { keepalive: false, signal: AbortSignal.timeout(1000) }),
      { code: 'ECONNREFUSED' },
    );
  }
}
