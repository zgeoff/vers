import assert from 'node:assert/strict';
import { createReplayClient } from '@vers/replay-http';
import { isRules } from '@vers/rules/contract';
import { buildChains, playChains, runReplay } from '@vers/rules/fixtures';
import { createClientOptions, readSettings } from '@vers/service-http';
import { statNames } from '@vers/stats/names';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { checkAdmission } from './admission/check-admission';
import { checkChangedChain } from './admission/check-changed-chain';
import { runProcessTrial } from './processes/run-process-trial';
import { checkLongestStage } from './replay/check-longest-stage';
import { checkSignIn } from './sign-in/check-sign-in';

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
    features: [],
    game: [await exportSPKI(keys.publicKey)],
    operator: [],
    web: [],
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
  ACCOUNTS_URL: origin,
});

assert.equal(settings.kind, 'settings');

const boot = { settings: settings.settings, clock: { now: Date.now } };
const replay = createReplayClient(createClientOptions(boot, 'replay'), statNames);
const play = replay.play;
const check = replay.playChains;
const file = { source: await Bun.file(path).text(), hash };

const rules: unknown = await import(path);

assert.ok(isRules(rules));

const results = playChains(rules, buildChains());
const chains = results.chains;

assert.equal(chains.length, 39);

const last = chains.at(-1);
const input = chains.find((chain) => chain.input.name === 'starter')?.input;

assert.ok(last);
assert.ok(input);

const starter = runReplay(rules, input);

const recording: unknown = await Bun.file(recorded).json();

assert.ok(recording !== null && typeof recording === 'object');
assert.ok('results' in recording && 'starter' in recording);
assert.deepEqual(recording.results, results);
assert.deepEqual(recording.starter, starter);

const opening = starter.opening;
const closing = starter.closing;
const steps = starter.steps;
const pay = closing.stated.pay;
const [firstStep] = steps;

assert.ok(firstStep);
assert.ok(pay !== null && typeof pay === 'object' && 'figures' in pay);

const content = input.content;

const start = {
  rulesFile: file,
  settled: {
    avatarID: input.avatarID,
    mapSeed: input.mapSeed,
    entryID: null,
    openEntryID: null,
    records: [],
    core: null,
    xp: 0,
    level: 1,
  },
  entry: {
    ...opening,
    nodes: input.facts.filter((fact) => fact.kind === 'revealed-node').slice(0, 1),
    gear: [],
    content,
    steps: [],
  },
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
  assert.deepEqual(opened.state.core, opening.stated.core);

  const close = {
    rulesFile: file,
    settled: opened.state,
    entry: { ...closing, nodes: [], gear: [], content, steps },
    stageKey: new Uint8Array(32),
  };

  await assert.rejects(play({ ...close, stageKey: new Uint8Array(31) }), /refused play \(400\)/u);

  const tooMany = Array.from({ length: 1001 }, () => firstStep);

  await assert.rejects(
    play({ ...close, entry: { ...close.entry, steps: tooMany } }),
    /refused play \(400\)/u,
  );

  const proved = await play(close);

  assert.equal(proved.kind, 'proved');
  assert.deepEqual(proved.state.core, closing.stated.core);
  assert.deepEqual(proved.figures, pay['figures']);
  assert.equal(proved.drops.length, 1);

  const [drop] = proved.drops;

  assert.ok(drop?.kind === 'item');
  assert.equal(drop.item.id, `${closing.id}:0:rusty-sword`);

  const falseTime = await play({
    ...close,
    entry: { ...close.entry, playedMs: closing.playedMs + 1 },
  });

  assert.equal(falseTime.kind, 'differs');
  assert.equal(falseTime.differences[0]?.path, 'playedMs');

  await assert.rejects(check(file, []), /refused playChains \(400\)/u);

  await checkAdmission(deadlines);
  await checkLongestStage(play, rules, input, start);

  const exiting = 'process.exit(1);';

  const exitingHash = new Bun.CryptoHasher('sha256').update(exiting).digest('hex');

  const crashed = await play({ ...start, rulesFile: { source: exiting, hash: exitingHash } });

  assert.deepEqual(crashed, { kind: 'stopped', reason: 'crashed' });

  if (!deadlines) {
    await runProcessTrial(close, proved);
    await checkSignIn();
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
  const silent = { ...boot.settings, urls: { REPLAY_URL: silence.url.href } };
  const options = createClientOptions({ ...boot, settings: silent }, 'replay');
  const peer = createReplayClient(options, statNames);
  const began = performance.now();
  const lost = peer.playChains(file, chains);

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
