import assert from 'node:assert/strict';
import { featuresShape } from '@vers/feature/tables';
import { createGameClient, createHoldsClient, createToolsClient } from '@vers/game-http';
import type { Ask, Consent } from '@vers/ledger-contract';
import type { RunningGame, startGame } from '@vers/play';
import type { BuiltRulesFile } from '@vers/play/contract';
import { gameShape } from '@vers/play/tables';
import { isContentDocument } from '@vers/rules/contract';
import { buildGoldContent } from '@vers/rules/fixtures';
import type { Boot, Listening, Settings } from '@vers/service-http';
import type { Engine, FileShape } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { startTestSigner } from '@vers/test-signer';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';
import { observeLedger } from './observe-ledger';
import { readThroughRestart } from './src/calls/read-through-restart';
import type { createClock } from './src/create-clock';
import { createNetwork } from './src/create-network';
import { limitCall } from './src/limit-call';
import { collectCommits } from './src/observations/collect-commits';
import { createLedgerReader } from './src/observations/create-ledger-reader';
import { observeGameWrites } from './src/observations/observe-game-writes';
import { observePeers } from './src/observations/observe-peers';
import { readAvatarRow } from './src/observations/read-avatar-row';
import { observeTransactions } from './src/observe-transactions';
import { buildServiceEnv } from './src/processes/build-service-env';
import { createFileObserver } from './src/processes/create-file-observer';
import { launchService } from './src/processes/launch-service';
import { startGateway } from './src/processes/start-gateway';
import type { ServiceName as Service } from './src/processes/types';
import type { Controls, ProcessHome } from './src/types';

type Send = NonNullable<Boot['send']>;

type Main = (
  boot: Boot,
  random?: (size: number) => Uint8Array,
  content?: ReturnType<typeof buildGoldContent>,
  trialLimits?: Parameters<typeof startGame>[0]['limits'],
) => Listening | Promise<Listening>;

interface ServiceControls extends Controls {
  // where the services run as processes, or nothing when they all run in this one
  readonly home?: ProcessHome | undefined;
}

// a feature of the simulator's own, so that a test can move goods with every real one removed
const TRIAL = 'trial';

export async function startServices(
  clock: ReturnType<typeof createClock>,
  random: (size: number) => Uint8Array,
  running: Array<{ stop: () => void | Promise<void> }>,
  controls: ServiceControls,
) {
  const home = controls.home;
  const network = createNetwork();
  const peers = observePeers(controls);
  const commits = collectCommits();

  const approvals = new Map<string, unknown>();

  const ledger = observeLedger(approvals);

  const arms = new Map<Service, (saves: number) => Promise<void>>();

  let failedObservation = false;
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
  const releaser = await generateKeyPair('Ed25519', { extractable: true });
  const releaseKey = await exportPKCS8(releaser.privateKey);

  const faults: Array<string> = [];

  const services = {
    game: [pub],
    features: [await exportSPKI(features.publicKey)],
    operator: [await exportSPKI(operator.publicKey)],
    release: [await exportSPKI(releaser.publicKey)],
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

      await arms.get(service)?.(saves);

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

  const start = (
    service: Service,
    load: () => Promise<{ main: Main }>,
    urls: Settings['urls'] = {},
  ) => {
    let engine: Engine | undefined;
    let current: Pick<Listening, 'stop'> | undefined;
    let fence: (() => void) | undefined;
    let pass: Send | undefined;
    let launches = 0;

    const readSettings = (): Settings => ({
      ...base,
      service,
      urls,
      signingKey: service === 'features' ? featureKey : base.signingKey,
    });

    // what the service sends its own calls with
    const createSend = (endpoint: ReturnType<typeof network.endpoint>): Send =>
      service === 'game'
        ? (request, timeoutMs) => {
            const call = peers.send(endpoint.send, endpoint.active);

            const limited =
              controls.hasDeadlines === true && timeoutMs !== undefined
                ? limitCall(call, clock.schedule, timeoutMs)
                : call;

            return endpoint.protect(limited)(request);
          }
        : endpoint.send;

    // a process calls real addresses, and each one stays the same after a restart
    const openGateways = () =>
      Object.fromEntries(
        Object.entries(urls).map(([name, target]) => {
          const gateway = startGateway(target, (request) => {
            assert.ok(pass);

            return pass(request);
          });

          running.push(gateway);

          return [name, gateway.url];
        }),
      );

    const gateways = home ? openGateways() : {};

    const launchProcess = async (place: ProcessHome) => {
      const endpoint = network.endpoint(service);
      const timers = clock.startTimers();

      pass = createSend(endpoint);

      fence = () => {
        endpoint.fence();
        timers.stop();
      };

      const settings = { ...readSettings(), urls: gateways };
      const env = buildServiceEnv(settings, place.folder);

      const child = await launchService({
        service,
        env,
        clockPath: place.clockPath,
        draws: `${place.seed}:${launches++}`,
        schedule: timers.schedule,
        track: place.track,
        reportFault: (message) => {
          faults.push(message);
        },
        reportDeath: (signal) => {
          // a service may end by itself only before the save that a step armed
          failedObservation ||= signal !== 'SIGKILL' || !remaining.delete(service);

          interrupted.add(service);
          fence?.();
        },
      });

      current = child;

      arms.set(service, child.arm);

      const answer = async (request: Request) => {
        const reply = await child.send(request);

        if (service === 'game') {
          drain?.();
        }

        return reply ?? new Response(null, { status: 503 });
      };

      const listener = endpoint.listen(peers.receive(service, answer));

      if (service === 'game') {
        advanceRetry = timers.advanceRetry;

        if (!engine) {
          const file = env['FILE'];

          assert.ok(file !== undefined);

          engine = openBunEngine(file);

          engines.set(service, engine);

          drain = createFileObserver(engine, {
            recordWrites: commits.record,
            recordLedger: ledger.record,
          });
        }
      }

      return listener.url.origin;
    };

    const launchHere = async () => {
      const entry = await load();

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
        send: createSend(endpoint),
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

            const record = observeGameWrites(engine, commits.record);
            const readLedger = createLedgerReader(engine);

            drain = () => {
              record();

              ledger.record(readLedger());
            };
          }
        },
        settings: readSettings(),
      };

      try {
        const listening = await (service === 'game'
          ? entry.main(boot, random, content, { [TRIAL]: [] })
          : entry.main(boot));

        current = listening;

        if (service === 'game') {
          game = listening;
          advanceRetry = timers.advanceRetry;
        }

        const health = await network.send(new Request(new URL('/health', listening.url).href));

        assert.equal(health.status, 200, service);

        ready = true;

        return listening.url.origin;
      } catch (error) {
        fence?.();
        throw error;
      }
    };

    const launch = () => (home ? launchProcess(home) : launchHere());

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

  const KEYS_URL = await start('keys', () => import('@vers/keys'));
  const REPLAY_URL = await start('replay', () => import('@vers/replay'));

  const GAME_URL = await start('game', () => import('@vers/game'), {
    KEYS_URL,
    REPLAY_URL,
    ACCOUNTS_URL: signer.url,
  });

  const origin = await start('features', () => import('@vers/features'), { GAME_URL });

  const session = signer.startSession('simulator');

  // the game's own loops commit in another process with no word here, so each look reads them first
  const readCommits = () => {
    if (home) {
      drain?.();
    }
  };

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

  const openTools = (from: 'operator' | 'release', privateKey: string) =>
    createToolsClient(
      {
        from,
        origin: GAME_URL,
        privateKey,
        clock,
        send: network.send,
        readTrace: () => {},
      },
      isContentDocument,
    );

  // the running game's own calls, or an operator's when the game is a process
  const readContentStore = () => {
    if (home) {
      const store = openTools('operator', operatorKey).content;

      return {
        ...store,
        readLive: () => readThroughRestart(store.readLive, recover),
        readContent: (version: string | null) =>
          readThroughRestart(() => store.readContent(version), recover),
      };
    }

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

      const store = readContentStore();

      const live = await store.readLive();

      if (home) {
        const answer = await store.readContent(live.contentVersion);

        assert.ok(answer.kind === 'found');

        return openTools('release', releaseKey).addVersion(live.number, rulesFile, answer.content);
      }

      assert.ok(game && isRunningGame(game));

      return game.addVersion({ checkedAgainst: live.number, content: null, rulesFile });
    },
    readAvatarRow: (avatarID: string) => {
      const engine = engines.get('game');

      assert.ok(engine);

      readCommits();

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
      readCommits();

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
