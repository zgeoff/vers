import assert from 'node:assert/strict';
import { featuresShape } from '@vers/feature/tables';
import { createHoldsClient } from '@vers/game-http';
import type { RunningGame } from '@vers/play';
import { gameShape } from '@vers/play/tables';
import { buildGoldContent } from '@vers/rules/fixtures';
import type { Boot, Listening, Settings } from '@vers/service-http';
import type { Engine, FileShape } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { startTestSigner } from '@vers/test-signer';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { observeShop } from './observe-shop';
import type { createClock } from './src/create-clock';
import { createNetwork } from './src/create-network';
import { limitCall } from './src/limit-call';
import { collectCommits } from './src/observations/collect-commits';
import { observeGameWrites } from './src/observations/observe-game-writes';
import { observePeers } from './src/observations/observe-peers';
import { observeTransactions } from './src/observe-transactions';
import type { Controls } from './start-world';

type Service = Exclude<Settings['service'], 'accounts'>;

type Main = (
  boot: Boot,
  random?: (size: number) => Uint8Array,
  content?: ReturnType<typeof buildGoldContent>,
) => Listening | Promise<Listening>;

export async function startServices(
  clock: ReturnType<typeof createClock>,
  random: (size: number) => Uint8Array,
  running: Array<{ stop: () => void | Promise<void> }>,
  controls: Controls,
) {
  const network = createNetwork();
  const peers = observePeers(controls);
  const commits = collectCommits();

  const approvals = new Map<string, unknown>();

  let failedObservation = false;
  let ledger: ReturnType<typeof observeShop> | undefined;
  let drain: (() => void) | undefined;
  let advanceRetry: (() => boolean) | undefined;
  const account = network.endpoint('signer');

  const keys = await generateKeyPair('Ed25519', { extractable: true });
  const pub = await exportSPKI(keys.publicKey);

  const signer = await startTestSigner({
    clock,
    listen: account.listen,
    port: 0,
    gameKeys: [pub],
  });

  running.push(signer);

  const features = await generateKeyPair('Ed25519', { extractable: true });
  const featureKey = await exportPKCS8(features.privateKey);
  const operator = await generateKeyPair('Ed25519', { extractable: true });
  const operatorKey = await exportPKCS8(operator.privateKey);

  const faults: Array<string> = [];

  const services = {
    game: [pub],
    features: [await exportSPKI(features.publicKey)],
    operator: [await exportSPKI(operator.publicKey)],
    release: [],
    web: [],
  };

  const base = {
    release: 'test',
    file: ':memory:',
    port: 0,
    threads: controls.fightsAtOnce ?? 1,
    fightsAtOnce: controls.fightsAtOnce ?? 1,
    root: new Uint8Array(32).fill(9),
    signingKey: await exportPKCS8(keys.privateKey),
    publicKeys: { services, ...signer.publicKeys },
  };

  const remaining = new Map<Service, number>();
  const restart = new Map<Service, () => Promise<void>>();
  const engines = new Map<Service, Engine>();

  const restarts: Array<Service> = [];
  const content = buildGoldContent();
  let interrupted: Service | undefined;
  let game: Listening | undefined;

  const recover = async () => {
    if (!interrupted) {
      return false;
    }

    const service = interrupted;
    const launch = restart.get(service);

    assert.ok(launch);

    await launch();

    restarts.push(service);

    interrupted = undefined;

    return true;
  };

  const kill = async (service: Service, saves: number) => {
    if (saves && service !== 'keys' && service !== 'replay') {
      remaining.set(service, saves);

      return;
    }

    remaining.delete(service);

    interrupted = service;

    await recover();
  };

  const wipe = async (service: Service, shape: FileShape) => {
    const engine = engines.get(service);

    const wipeMigration = shape.migrations.findLast((migration) =>
      migration.name.startsWith('wipe-'),
    );

    assert.ok(engine && wipeMigration);
    wipeMigration.up(engine.all);

    await kill(service, 0);
  };

  const start = async (
    service: Service,
    source: Promise<{ main: Main }>,
    urls: Settings['urls'] = {},
  ) => {
    const entry = await source;

    let engine: ReturnType<typeof openBunEngine> | undefined;
    let current: Listening | undefined;
    let fence: (() => void) | undefined;

    const launch = async () => {
      const endpoint = network.endpoint(service);
      const timers = clock.startTimers();
      let writer: ReturnType<typeof observeTransactions> | undefined;
      let ready = false;

      fence = () => {
        endpoint.fence();
        timers.stop();
        writer?.close();
      };

      const interrupt = () => {
        const count = remaining.get(service);

        if (!ready || count === undefined || count === 0) {
          return false;
        }

        if (count > 1) {
          remaining.set(service, count - 1);

          return false;
        }

        remaining.delete(service);

        interrupted = service;
        fence?.();

        return true;
      };

      const boot: Boot = {
        clock: { now: clock.now, schedule: timers.schedule },
        startWatchdog: () => () => {},
        reportError: (error) => {
          const message = error instanceof Error ? error.message : String(error);

          faults.push(message);
        },
        listen: (handle) => endpoint.listen(peers.receive(service, handle)),
        send:
          service === 'game'
            ? (request, timeoutMs) => {
                const call = peers.send(endpoint.send, endpoint.active);

                const limited =
                  controls.hasDeadlines === true && timeoutMs !== undefined
                    ? limitCall(call, clock.schedule, timeoutMs)
                    : call;

                return endpoint.protect(limited)(request);
              }
            : endpoint.send,
        openEngine(path) {
          assert.equal(path, ':memory:');

          engine ??= openBunEngine(':memory:');

          engines.set(service, engine);

          writer = observeTransactions(engine, interrupt, () => {
            if (service === 'game') {
              try {
                drain?.();
              } catch {
                failedObservation = true;
              }
            }
          });

          return writer;
        },
        beginStep(step) {
          if (step === 'loops' && service === 'game' && !drain) {
            assert.ok(engine);

            const shop = observeShop(engine, approvals);

            ledger = shop;

            const record = observeGameWrites(engine, commits.record);

            drain = () => {
              record();

              shop.commit();
            };
          }
        },
        settings: {
          ...base,
          service,
          urls,
          signingKey: service === 'features' ? featureKey : base.signingKey,
        },
      };

      try {
        current = await (service === 'game' ? entry.main(boot, random, content) : entry.main(boot));

        if (service === 'game') {
          game = current;
          advanceRetry = timers.advanceRetry;
        }

        const health = await network.send(new Request(new URL('/health', current.url).href));

        assert.equal(health.status, 200, service);

        ready = true;

        return current.url.origin;
      } catch (error) {
        fence?.();
        throw error;
      }
    };

    const stop = async () => {
      fence?.();
      const listener = current;

      current = undefined;

      await listener?.stop();
    };

    running.push({
      stop: async () => {
        try {
          await stop();
        } finally {
          engine?.close();
        }
      },
    });

    restart.set(service, async () => {
      await stop();
      await launch();
    });

    return launch();
  };

  const KEYS_URL = await start('keys', import('@vers/keys'));
  const REPLAY_URL = await start('replay', import('@vers/replay'));

  const GAME_URL = await start('game', import('@vers/game'), {
    KEYS_URL,
    REPLAY_URL,
    ACCOUNTS_URL: signer.url,
  });

  const origin = await start('features', import('@vers/features'), { GAME_URL });

  const session = signer.startSession('simulator');

  assert.ok(ledger);

  // the running game's own content calls, which no player and no service reaches
  const readContentStore = () => {
    assert.ok(game && hasContent(game));

    return game.content;
  };

  return {
    clock,
    kill,

    // a release restarts the game before it adds a version
    releaseContent: async (next: typeof content) => {
      await kill('game', 0);

      const store = readContentStore();

      const live = await store.readLive();

      const document = { ...next, contentVersion: live.contentVersion };

      const answer = await store.publishContent(document, live.number);

      assert.equal(answer.kind, 'published');
    },
    readContentStore,
    holds: createHoldsClient({
      from: 'operator',
      origin: GAME_URL,
      privateKey: operatorKey,
      clock,
      send: network.send,
      readTrace: () => {},
    }),

    // what each service told an agent, the oldest first
    faults,

    // runs each database's own wipe again, and starts its service on what's left
    async wipeAvatars() {
      await wipe('game', gameShape);
      await wipe('features', featuresShape);
    },
    replaceKeyRoot: () => {
      base.root = new Uint8Array(32).fill(7);

      return kill('keys', 0);
    },
    recover,
    restarts,
    interrupted: () => Boolean(interrupted),
    GAME_URL,
    session,
    signer,
    origin,
    approvals,
    proofs: peers.proofs,
    send: network.send,
    checkObservations: () => {
      if (failedObservation) {
        throw new Error('Committed observation failed');
      }
    },
    unexplainedGoods: ledger.unexplainedGoods,
    batches: ledger.batches,
    clears: commits.clears,
    settlements: commits.settlements,
    accepted: commits.accepted,
    reports: commits.reports,
    advanceRetry: () => advanceRetry?.() ?? false,
  };
}

function hasContent(running: Listening): running is Listening & Pick<RunningGame, 'content'> {
  return 'content' in running;
}
