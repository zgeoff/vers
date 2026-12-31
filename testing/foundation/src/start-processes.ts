import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGameClient } from '@vers/game-http';
import { createClientOptions, readSettings } from '@vers/service-http';
import type { Boot, Settings } from '@vers/service-http';
import { statNames } from '@vers/stats/names';
import { startTestSigner } from '@vers/test-signer';
import { exportPKCS8, exportSPKI, generateKeyPair } from 'jose';

type Service = Exclude<Settings['service'], 'accounts'>;

interface Started {
  readonly service: Service;
  readonly pid: number;
  readonly url: string;
  readonly directory: string;
}

const hostname = '127.0.0.1';

interface ProcessOptions {
  readonly routeReplay?: (url: string) => string;
  readonly generation?: number;
  readonly content?: 'released' | 'recorded';
}

export async function startProcesses(
  onStarted: (child: Started) => void,
  setup: ProcessOptions = {},
) {
  let generation = setup.generation ?? 0;

  const game = await createKeys();
  const accounts = await createKeys();
  const features = await createKeys();

  const directory = mkdtempSync(join(tmpdir(), 'vers-foundation-'));
  const time = join(directory, 'example-time');
  const clock = { now: () => (existsSync(time) ? Number(readFileSync(time, 'utf8')) : Date.now()) };
  let accountsBoot: Boot | undefined;

  const signer = await startTestSigner({
    clock,
    callsToGame: {
      readAccountID: (avatarID) => {
        assert.ok(accountsBoot);

        const options = createClientOptions(accountsBoot, 'game');

        return createGameClient(options, statNames).readAccountID(avatarID);
      },
    },
    port: 0,
    gameKeys: [game.publicKey],
  }).catch((error: unknown) => {
    rmSync(directory, { recursive: true, force: true });
    throw error;
  });

  const publicKeys = JSON.stringify({
    ...signer.publicKeys,
    services: {
      game: [game.publicKey],
      accounts: [accounts.publicKey],
      features: [features.publicKey],
      operator: [],
      release: [],
      publisher: [],
    },
  });

  const release = crypto.randomUUID();

  const children = new Map<Service, Bun.Subprocess>();
  const reservations = new Map<Service, ReturnType<typeof reservePort>>();
  const environments = new Map<Service, Record<string, string>>();

  let closed = false;

  const current = (service: Service) => {
    const child = children.get(service);

    assert.ok(child);

    return { service, directory, pid: child.pid, url: readURL(service) };
  };

  const readURL = (service: Service) => {
    const reservation = reservations.get(service);

    assert.ok(reservation);

    return `http://${hostname}:${reservation.port}`;
  };

  const checkHealth = async (service: Service) => {
    const response = await fetch(new URL('/health', readURL(service)), {
      redirect: 'error',
      keepalive: false,
      signal: AbortSignal.timeout(2000),
    });

    assert.equal(response.status, 200);

    const health: unknown = await response.json();

    assert.ok(health !== null && typeof health === 'object' && 'startedAtMs' in health);
    assert.ok(Number.isSafeInteger(health.startedAtMs));
    assert.deepEqual(health, { service, release, startedAtMs: health.startedAtMs });
  };

  const kill = async (service: Service) => {
    const child = children.get(service);

    assert.ok(child);
    assert.ok(!closed && child.exitCode === null && child.signalCode === null);
    child.kill('SIGKILL');

    await child.exited;

    assert.equal(child.signalCode, 'SIGKILL');
  };

  const stop = async () => {
    if (closed) {
      return;
    }

    closed = true;

    const results = await Promise.allSettled([
      ...[...reservations.values()].map((reservation) =>
        Promise.resolve().then(() => {
          reservation.close();

          return true;
        }),
      ),
      ...[...children.values()].map(async (child) => {
        if (child.exitCode === null && child.signalCode === null) {
          child.kill('SIGKILL');
        }

        await child.exited;
      }),
      signer.stop(),
    ]);

    rmSync(directory, { recursive: true, force: true });

    if (results.some((result) => result.status === 'rejected')) {
      throw new Error('Preview cleanup failed');
    }
  };

  const restart = async (service: Service) => {
    assert.ok(!closed);

    const previous = children.get(service);

    assert.ok(!previous || previous.exitCode !== null || previous.signalCode !== null);

    const env = environments.get(service);

    assert.ok(env);

    const ready = Promise.withResolvers<void>();

    reservations.get(service)?.close();

    const child = Bun.spawn(
      [
        process.execPath,
        '--no-env-file',
        join(import.meta.dir, 'run-service-child.ts'),
        service,
        ...(service === 'game' ? [String(++generation), setup.content ?? 'released'] : []),
      ],
      {
        env,
        cwd: directory,
        stdin: 'ignore',
        stdout: 'ignore',
        stderr: 'ignore',
        ipc(message: unknown) {
          if (message === env['PORT']) {
            ready.resolve();
          }
        },
      },
    );

    children.set(service, child);

    const timer = setTimeout(() => {
      ready.reject(new Error(`${service} startup timeout`));
    }, 10_000);

    try {
      await Promise.race([
        ready.promise,
        child.exited.then((code) => {
          throw new Error(`${service} exited during startup (${code})`);
        }),
      ]);

      await checkHealth(service);

      onStarted(current(service));
    } catch (error) {
      await stop();

      throw error;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const order = ['keys', 'replay', 'game', 'features'] as const;

    for (const service of order) {
      reservations.set(service, reservePort());
    }

    const settings = {
      keys: { LOOT_ROOT: '01'.repeat(32) },
      replay: { THREADS: '1' },
      game: {
        SIGNING_KEY: game.privateKey,
        ACCOUNTS_URL: signer.url,
        KEYS_URL: readURL('keys'),
        REPLAY_URL: setup.routeReplay?.(readURL('replay')) ?? readURL('replay'),
        FIGHTS_AT_ONCE: '1',
      },
      features: { SIGNING_KEY: features.privateKey, GAME_URL: readURL('game') },
    };

    for (const service of order) {
      environments.set(service, {
        PORT: new URL(readURL(service)).port,
        GIT_SHA: release,
        PUBLIC_KEYS: publicKeys,
        ...(service === 'keys' || service === 'replay'
          ? {}
          : { FILE: join(directory, `${service}.db`) }),
        ...settings[service],
      });

      await restart(service);
    }

    const parsed = readSettings('game', environments.get('game') ?? {});

    assert.ok(parsed.kind === 'settings');

    const gameBoot = { hostname, clock, settings: parsed.settings };

    const accountSettings = readSettings('accounts', {
      PORT: '3000',
      GIT_SHA: release,
      PUBLIC_KEYS: publicKeys,
      FILE: ':memory:',
      SIGNING_KEY: accounts.privateKey,
      GAME_URL: readURL('game'),
    });

    assert.ok(accountSettings.kind === 'settings');

    accountsBoot = { hostname, clock, settings: accountSettings.settings };

    const featuresSettings = readSettings('features', environments.get('features') ?? {});

    assert.ok(featuresSettings.kind === 'settings');

    const featuresBoot = {
      hostname,
      clock,
      settings: featuresSettings.settings,
    };

    return { signer, directory, gameBoot, featuresBoot, current, restart, kill, stop, checkHealth };
  } catch (error) {
    await stop();

    throw error;
  }
}

async function createKeys() {
  const pair = await generateKeyPair('Ed25519', { extractable: true });

  return {
    privateKey: await exportPKCS8(pair.privateKey),
    publicKey: await exportSPKI(pair.publicKey),
  };
}

function reservePort() {
  const listener = Bun.listen({ hostname, port: 0, socket: { data() {} } });
  const port = listener.port;
  let open = true;

  return {
    port,
    close() {
      if (open) {
        listener.stop(true);

        open = false;
      }
    },
  };
}
