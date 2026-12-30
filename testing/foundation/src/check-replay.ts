import assert from 'node:assert/strict';
import { createPeerCall, readSettings } from '@vers/service-http';
import { statNames } from '@vers/stats/names';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { checkAdmission } from './admission/check-admission';
import { checkChangedChain } from './admission/check-changed-chain';
import { runProcessTrial } from './run-process-trial';

const [binary, path, hash, recorded, mode] = Bun.argv.slice(2);

if (binary === undefined || path === undefined || hash === undefined || recorded === undefined) {
  throw new Error('Expected executable, rules path, hash and recording');
}

const deadlines = mode === 'service-deadlines';

const keys = await generateKeyPair('Ed25519', { extractable: true });

const publicKeys = JSON.stringify({
  players: [],
  yeses: [],
  services: {
    accounts: [],
    features: [],
    game: [await exportSPKI(keys.publicKey)],
    operator: [],
    publisher: [],
    release: [],
  },
});

const hostname = '127.0.0.1';
const reservation = Bun.serve({ hostname, port: 0, fetch: () => new Response() });
const origin = reservation.url.href;
const port = reservation.url.port;

await reservation.stop(true);

const settings = readSettings('game', {
  PORT: port,
  PUBLIC_KEYS: publicKeys,
  SIGNING_KEY: await exportPKCS8(keys.privateKey),
  KEYS_URL: origin,
  REPLAY_URL: origin,
});

assert.equal(settings.kind, 'settings');

const boot = { settings: settings.settings, clock: { now: Date.now } };
const check = createPeerCall(boot, 'replay', 'playChains');
const file = { source: await Bun.file(path).text(), hash };

const recording: unknown = await Bun.file(recorded).json();

assert.ok(recording !== null && typeof recording === 'object' && 'results' in recording);

const results = recording.results;

assert.ok(
  results !== null &&
    typeof results === 'object' &&
    'chains' in results &&
    Array.isArray(results.chains),
);

const chains: Array<unknown> = results.chains;

assert.equal(chains.length, 19);

const last = chains.at(-1);

assert.ok(last !== null && typeof last === 'object' && 'input' in last);
assert.ok(last.input !== null && typeof last.input === 'object' && 'name' in last.input);

const play = createPeerCall(boot, 'replay', 'play', statNames);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

const starter = chains.find(
  (chain) => isRecord(chain) && isRecord(chain['input']) && chain['input']['name'] === 'starter',
);

assert.ok(isRecord(starter) && isRecord(starter['input']));

const input = starter['input'];

assert.ok(Array.isArray(input['facts']));
assert.ok('starter' in recording && isRecord(recording.starter));

const opening = recording.starter['opening'];
const closing = recording.starter['closing'];
const steps = recording.starter['steps'];

assert.ok(isRecord(opening) && isRecord(opening['stated']));
assert.ok(isRecord(closing) && isRecord(closing['stated']) && isRecord(closing['stated']['pay']));
assert.ok(typeof closing['playedMs'] === 'number' && typeof closing['id'] === 'string');
assert.ok(Array.isArray(steps) && steps.length > 0);

const content = input['content'];

const start = {
  rulesFile: file,
  settled: {
    avatarID: input['avatarID'],
    mapSeed: input['mapSeed'],
    entryID: null,
    records: [],
    core: null,
    xp: 0,
    level: 1,
  },
  entry: { ...opening, nodes: input['facts'].slice(0, 1), content, steps: [] },
  stageKey: null,
};

const child = Bun.spawn([binary], {
  env: { PORT: port, PUBLIC_KEYS: publicKeys, THREADS: '1', GIT_SHA: hash },
  stdout: 'inherit',
  stderr: 'inherit',
});

try {
  const deadline = Date.now() + 5000;

  for (;;) {
    assert.equal(child.exitCode, null);
    assert.ok(Date.now() < deadline, 'Replay failed to start');

    const response = await fetch(new URL('/health', origin), {
      signal: AbortSignal.timeout(500),
    }).catch(() => null);

    if (response?.ok === true) {
      const health: unknown = await response.json();

      assert.ok(
        health !== null &&
          typeof health === 'object' &&
          'release' in health &&
          health.release === hash,
      );

      break;
    }

    await Bun.sleep(20);
  }

  const unsigned = await fetch(new URL('/services/playChains', origin), { method: 'POST' });

  assert.equal(unsigned.status, 401);

  const unauthorized = await fetch(new URL('/services/play', origin), { method: 'POST' });

  assert.equal(unauthorized.status, 401);

  const opened = await play(start);

  assert.equal(opened.kind, 'proved');
  assert.deepEqual(opened.state.core, opening['stated']['core']);

  const close = {
    rulesFile: file,
    settled: opened.state,
    entry: { ...closing, nodes: [], content, steps },
    stageKey: new Uint8Array(32),
  };

  await assert.rejects(play({ ...close, stageKey: new Uint8Array(31) }), /refused play \(400\)/u);

  const tooMany = Array.from({ length: 1001 }, (): unknown => steps.at(0));

  await assert.rejects(
    play({ ...close, entry: { ...close.entry, steps: tooMany } }),
    /refused play \(400\)/u,
  );

  const proved = await play(close);

  assert.equal(proved.kind, 'proved');
  assert.deepEqual(proved.state.core, closing['stated']['core']);
  assert.deepEqual(proved.figures, closing['stated']['pay']['figures']);
  assert.equal(proved.drops.length, 1);

  const [drop] = proved.drops;

  assert.ok(drop?.kind === 'item');
  assert.equal(drop.item.id, `${closing['id']}:0:rusty-sword`);

  const falseTime = await play({
    ...close,
    entry: { ...close.entry, playedMs: closing['playedMs'] + 1 },
  });

  assert.equal(falseTime.kind, 'differs');
  assert.equal(falseTime.differences[0]?.path, 'playedMs');

  await assert.rejects(check(file, []), /refused playChains \(400\)/u);

  await checkAdmission(deadlines);

  if (!deadlines) {
    await runProcessTrial(close, proved);
  }

  const match = await check(file, chains);

  assert.deepEqual(match, { kind: 'match' });

  const changed = chains.with(chains.length - 1, { ...last, result: [{ result: 'changed' }] });

  const mismatch = await check(file, changed);

  assert.deepEqual(mismatch, { kind: 'differs', chain: last.input.name });

  if (!deadlines) {
    await checkChangedChain(
      file,
      { play, playChains: check, fightsAtOnce: settings.settings.fightsAtOnce },
      results,
    );
  }

  const broken = await check({ ...file, source: `${file.source} ` }, chains);

  assert.deepEqual(broken, { kind: 'stopped' });

  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();

  const gate = Bun.serve({
    hostname,
    port: 0,
    fetch: async () => {
      started.resolve();

      await release.promise;

      return new Response();
    },
  });

  try {
    const source = `await fetch('${gate.url.href}');${deadlines ? 'while(true){}' : ''}`;
    const began = performance.now();
    const rulesFile = { source, hash: new Bun.CryptoHasher('sha256').update(source).digest('hex') };
    const pending = deadlines ? play({ ...start, rulesFile }) : check(rulesFile, chains);

    await Promise.race([
      started.promise,
      pending.then(() => {
        throw new Error('Worker never entered fixture');
      }),
    ]);

    const busy = await check(file, chains);

    assert.deepEqual(busy, { kind: 'busy' });

    const occupied = await play(start);

    assert.deepEqual(occupied, { kind: 'busy' });
    release.resolve();

    const stopped = await pending;

    if (deadlines) {
      assert.deepEqual(stopped, { kind: 'stopped', reason: 'deadline' });

      const elapsed = performance.now() - began;

      assert.ok(elapsed >= 14_950 && elapsed < 20_000, `Worker stopped after ${elapsed} ms`);
    } else {
      assert.deepEqual(stopped, { kind: 'stopped' });
    }
  } finally {
    release.resolve();

    await gate.stop(true);
  }

  const replayed = await play(close);

  assert.deepEqual(replayed, proved);

  const replacement = await check(file, chains);

  assert.deepEqual(replacement, { kind: 'match' });
} finally {
  child.kill('SIGTERM');

  const kill = setTimeout(() => {
    child.kill('SIGKILL');
  }, 5000);

  const code = await child.exited;

  clearTimeout(kill);

  assert.equal(code, 0);
}

const received = Promise.withResolvers<void>();

const silence = Bun.serve({
  hostname,
  port: 0,
  idleTimeout: 60,
  fetch: async (request) => {
    await request.arrayBuffer();

    received.resolve();

    return new Promise<Response>(() => {});
  },
});

try {
  const peer = createPeerCall(
    {
      ...boot,
      settings: { ...boot.settings, urls: { REPLAY_URL: silence.url.href } },
    },
    'replay',
    'playChains',
  );

  const began = performance.now();
  const lost = peer(file, chains);

  await Promise.race([
    received.promise,
    lost.then(() => {
      throw new Error('Request never arrived');
    }),
  ]);

  if (!deadlines) {
    await silence.stop(true);
  }

  const unknown = await lost;

  assert.deepEqual(unknown, { kind: 'unknown' });

  if (deadlines) {
    const elapsed = performance.now() - began;

    assert.ok(elapsed >= 34_950 && elapsed < 40_000, `Silent call took ${elapsed} ms`);
  }
} finally {
  await silence.stop(true);
}
