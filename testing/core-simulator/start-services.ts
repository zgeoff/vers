import assert from 'node:assert/strict';
import { featuresShape } from '@vers/feature/tables';
import { createGameClient, createHoldsClient } from '@vers/game-http';
import type { Ask, Consent } from '@vers/ledger-contract';
import type { RunningGame, startGame } from '@vers/play';
import type { BuiltRulesFile } from '@vers/play/contract';
import { gameShape } from '@vers/play/tables';
import { buildGoldContent } from '@vers/rules/fixtures';
import type { Boot, Listening, Settings } from '@vers/service-http';
import type { Engine, FileShape } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { startTestSigner } from '@vers/test-signer';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { observeLedger } from './observe-ledger';
import type { createClock } from './src/create-clock';
import { createNetwork } from './src/create-network';
import { limitCall } from './src/limit-call';
import { collectCommits } from './src/observations/collect-commits';
import { observeGameWrites } from './src/observations/observe-game-writes';
import { observePeers } from './src/observations/observe-peers';
import { readAvatarRow } from './src/observations/read-avatar-row';
import { observeTransactions } from './src/observe-transactions';
import type { Controls } from './src/types';

type Service = Exclude<Settings['service'], 'accounts'>;

type Main = (
  boot: Boot,
  random?: (size: number) => Uint8Array,
  content?: ReturnType<typeof buildGoldContent>,
  trialLimits?: Parameters<typeof startGame>[0]['limits'],
) => Listening | Promise<Listening>;

// a feature of the simulator's own, so that a test can move goods with every real one removed
const TRIAL = 'trial';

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
  let ledger: ReturnType<typeof observeLedger> | undefined;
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

  const interrupted = new Set<Service>();

  let releases = 0;
  let recovering: Promise<void> | undefined;
  let game: Listening | undefined;

  const restartStopped = async () => {
    for (const service of interrupted) {
      const launch = restart.get(service);

      assert.ok(launch);

      await launch();

      restarts.push(service);
      interrupted.delete(service);
    }
  };

  // two steps can meet the same stopped service, and it starts once for both
  const recover = async () => {
    if (interrupted.size === 0) {
      return false;
    }

    recovering ??= restartStopped();

    try {
      await recovering;
    } finally {
      recovering = undefined;
    }

    return true;
  };

  const kill = async (service: Service, saves: number) => {
    if (saves && service !== 'keys' && service !== 'replay') {
      remaining.set(service, saves);

      return;
    }

    remaining.delete(service);

    await recover();

    interrupted.add(service);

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
        interrupted.add(service);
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

            const observed = observeLedger(engine, approvals);

            ledger = observed;

            const record = observeGameWrites(engine, commits.record);

            drain = () => {
              record();

              observed.commit();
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
        current = await (service === 'game'
          ? entry.main(boot, random, content, { [TRIAL]: [] })
          : entry.main(boot));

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

  const signYes = async (avatarID: string, feature: string, ask: Ask): Promise<Consent> => {
    const signed = await signer.signYes(session, { by: avatarID, feature, ...ask });

    assert.equal(signed.kind, 'signed');

    approvals.set(
      signed.consent.signature,
      structuredClone({ ...ask, feature, yes: signed.consent }),
    );

    return signed.consent;
  };

  const trial = createGameClient(
    {
      from: 'features',
      origin: GAME_URL,
      privateKey: featureKey,
      clock,
      send: network.send,
      readTrace: () => {},
    },
    statNames,
  ).openLedger(TRIAL);

  // the running game's own content calls, which no player and no service reaches
  const readContentStore = () => {
    assert.ok(game && isRunningGame(game));

    return game.content;
  };

  return {
    clock,
    kill,

    // a release restarts the game before it adds a version
    releaseContent: async (next: typeof content) => {
      releases++;

      await kill('game', 0);

      const store = readContentStore();

      const live = await store.readLive();

      const document = { ...next, contentVersion: live.contentVersion };

      const answer = await store.publishContent(document, live.number);

      assert.equal(answer.kind, 'published');
    },
    readContentStore,

    releaseRules: async (rulesFile: BuiltRulesFile) => {
      releases++;

      await kill('game', 0);

      assert.ok(game && isRunningGame(game));

      const live = await game.content.readLive();

      return game.addVersion({ checkedAgainst: live.number, content: null, rulesFile });
    },
    readAvatarRow: (avatarID: string) => {
      const engine = engines.get('game');

      assert.ok(engine);

      return readAvatarRow(engine, avatarID);
    },
    signYes,

    async burnItem(avatarID: string, itemID: string) {
      const from = { kind: 'avatar' as const, avatarID };

      const ask: Ask = {
        key: itemID,
        moves: [{ kind: 'burn', from, goods: { items: [itemID], counts: [] } }],
      };

      const consent = await signYes(avatarID, TRIAL, ask);

      return trial.submit({ ...ask, consents: [consent] });
    },
    isCalling: network.isCalling,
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

    // how many of the restarts no release asked for
    crashes: () => restarts.length - releases,
    interrupted: () => interrupted.size > 0,
    GAME_URL,
    session,
    signer,
    origin,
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

function isRunningGame(
  running: Listening,
): running is Listening & Pick<RunningGame, 'addVersion' | 'content'> {
  return 'content' in running && 'addVersion' in running;
}
