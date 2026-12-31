import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ignoreRejection, toSettledResult } from '@zgeoff/std';
import type { Subprocess } from 'bun';
import {
  buildServiceEnv,
  buildWebEnv,
  localEngineHash,
  stackServiceFolders,
  stackServiceNames,
} from './build-stack-env';
import { createPostgresContainer } from './create-postgres-container';
import { readFreePorts } from './read-free-port';
import { runDatabaseSetup } from './run-database-setup';
import type { StackPorts } from './types';

const repoRoot = join(import.meta.dir, '..', '..', '..', '..', '..', '..');
const webRoot = join(repoRoot, 'apps', 'web');

export interface StackChild {
  readonly name: string;
  readonly command: ReadonlyArray<string>;
  readonly env: Readonly<Record<string, string>>;
  readonly cwd?: string;
  readonly healthURL: string;
}

export interface StackChildContext {
  readonly accountsFile: string;
  readonly ports: StackPorts;
  readonly databaseURL: string;
}

export interface LocalStackParts {
  readonly readyDeadlineMs: number;
  readonly stopGraceMs: number;
  readonly setupDatabase: (databaseURL: string) => Promise<void>;
  readonly readChildren: (context: StackChildContext) => Promise<ReadonlyArray<StackChild>>;
}

export const localStackParts: LocalStackParts = {
  // a fresh tmpfs database answers within a few seconds; a minute means it will not start
  readyDeadlineMs: 60_000,

  // under wringer's 5 s grace, so a child that ignores SIGTERM dies before wringer kills this
  // process
  stopGraceMs: 3000,
  setupDatabase: runDatabaseSetup,
  readChildren: readStackChildren,
};

export async function runLocalStack(parts: LocalStackParts = localStackParts): Promise<number> {
  const stopController = new AbortController();

  for (const signal of ['SIGTERM', 'SIGINT'] as const) {
    process.once(signal, () => {
      stopController.abort();
    });
  }

  const cleanup = new AsyncDisposableStack();

  let exitCode = 0;

  try {
    await runParts(cleanup, { parts, signal: stopController.signal });
  } catch (error) {
    process.stderr.write(`verify local: the start failed: ${String(error)}\n`);

    exitCode = 1;
  }

  try {
    await cleanup.disposeAsync();
  } catch (error) {
    process.stderr.write(`verify local: a part failed to stop: ${String(error)}\n`);

    exitCode = 1;
  }

  return exitCode;
}

async function readStackChildren(context: StackChildContext): Promise<ReadonlyArray<StackChild>> {
  const ports = context.ports;

  const stackEnvText = await Bun.file(join(webRoot, 'stack.env')).text();

  const services = await Promise.all(
    stackServiceNames.map(async (service): Promise<StackChild> => {
      const serviceRoot = join(repoRoot, 'services', stackServiceFolders[service]);

      const developmentEnvText = await Bun.file(join(serviceRoot, '.env.development')).text();

      return {
        name: service,
        command: ['bun', join(serviceRoot, 'src', 'serve.ts')],
        env: buildServiceEnv({
          service,
          ports,
          accountsFile: context.accountsFile,
          databaseURL: context.databaseURL,
          developmentEnvText,
          stackEnvText,
        }),
        healthURL: `http://127.0.0.1:${ports.services[service]}/health`,
      };
    }),
  );

  return [
    {
      name: 'resend-stub',
      command: ['bun', join(webRoot, 'src', 'test-utils', 'verify', 'serve-resend-stub.ts')],
      env: { RESEND_STUB_PORT: String(ports.resend) },
      healthURL: `http://127.0.0.1:${ports.resend}/health`,
    },
    {
      name: 'umami-stub',
      command: ['bun', join(webRoot, 'src', 'test-utils', 'verify', 'serve-umami-stub.ts')],
      env: { UMAMI_STUB_PORT: String(ports.umami) },
      healthURL: `http://127.0.0.1:${ports.umami}/health`,
    },
    ...services,
    {
      name: 'web',
      command: ['node', join(webRoot, 'server.mjs')],
      env: buildWebEnv({ ports, stackEnvText }),
      cwd: webRoot,
      healthURL: `http://127.0.0.1:${ports.web}/health`,
    },
  ];
}

interface RunPartsOptions {
  readonly parts: LocalStackParts;
  readonly signal: AbortSignal;
}

async function runParts(cleanup: AsyncDisposableStack, options: RunPartsOptions): Promise<void> {
  const parts = options.parts;
  const signal = options.signal;
  const startedAt = performance.now();
  const ports = readPorts();

  const dataDirectory = await mkdtemp(join(tmpdir(), 'vers-verify-'));

  const accountsFile = join(dataDirectory, 'accounts.db');

  cleanup.defer(() => rm(dataDirectory, { recursive: true, force: true }));

  // The cleanup runs last in, first out, so the container, registered after this, is removed
  // first. The children then stop together, inside the grace wringer gives before its SIGKILL.
  const children = new Set<Subprocess>();

  cleanup.defer(async () => {
    await Promise.all([...children].map((child) => stopChild(child, parts.stopGraceMs)));
  });

  // A failed part stops the other, and both settle before the failure throws. The container then
  // registers its removal before the cleanup runs, even when the build fails first.
  const partsController = new AbortController();

  const partsSignal = AbortSignal.any([signal, partsController.signal]);

  const [postgres, build] = await Promise.allSettled([
    abortOnFailure(
      createPostgresContainer(cleanup, {
        signal: partsSignal,
        readyDeadlineMs: parts.readyDeadlineMs,
      }),
      partsController,
    ),
    abortOnFailure(runWebBuild(partsSignal), partsController),
  ]);

  if (postgres.status === 'rejected') {
    throw postgres.reason;
  }

  if (build.status === 'rejected') {
    throw build.reason;
  }

  if (signal.aborted) {
    return;
  }

  await parts.setupDatabase(postgres.value.databaseURL);

  const stackChildren = await parts.readChildren({
    accountsFile,
    ports,
    databaseURL: postgres.value.databaseURL,
  });

  for (const child of stackChildren) {
    startChild(children, child);
  }

  await Promise.all(stackChildren.map((child) => waitForHealthy(child.healthURL, signal)));

  if (signal.aborted) {
    return;
  }

  const serviceEndpoints = stackServiceNames.map((service) => [
    service,
    `http://127.0.0.1:${ports.services[service]}`,
  ]);

  const startMs = Math.round(performance.now() - startedAt);

  const ready = JSON.stringify({
    event: 'ready',
    web: `http://127.0.0.1:${ports.web}`,
    resend: `http://127.0.0.1:${ports.resend}`,
    db: postgres.value.endpoint,
    accountsFile,
    container: postgres.value.name,
    ...Object.fromEntries(serviceEndpoints),
    startMs: String(startMs),
  });

  process.stdout.write(`${ready}\n`);

  await waitForAbort(signal);
}

function readPorts(): StackPorts {
  // the run's Chromium binds its DevTools port after the stack starts, so the stack leaves it free
  const devtoolsPort = Number(process.env['VERS_VERIFY_DEVTOOLS_PORT'] ?? 0);
  const free = readFreePorts(8, new Set([devtoolsPort]));

  const takePort = (): number => {
    const port = free.shift();

    if (port === undefined) {
      throw new Error('readPorts picked fewer ports than the stack has parts');
    }

    return port;
  };

  return {
    web: takePort(),
    resend: takePort(),
    umami: takePort(),
    services: {
      accounts: takePort(),
      activity: takePort(),
      avatar: takePort(),
      keys: takePort(),
      replay: takePort(),
    },
  };
}

async function stopChild(child: Subprocess, stopGraceMs: number): Promise<void> {
  child.kill('SIGTERM');

  const forceKill = setTimeout(() => {
    child.kill('SIGKILL');
  }, stopGraceMs);

  await child.exited;

  clearTimeout(forceKill);
}

async function abortOnFailure<T>(part: Promise<T>, controller: AbortController): Promise<T> {
  try {
    return await part;
  } catch (error) {
    controller.abort();
    throw error;
  }
}

// turbo restores the build from its cache when no input changed, and the engine hash is an input
async function runWebBuild(signal: AbortSignal): Promise<void> {
  const build = Bun.spawn(
    ['bunx', 'turbo', 'run', 'build', '--filter=@vers/web', '--output-logs=errors-only'],
    {
      cwd: repoRoot,
      env: { ...process.env, VITE_SIM_ENGINE_HASH: localEngineHash },
      stdout: 'ignore',
      stderr: 'inherit',
      signal,
    },
  );

  const exitCode = await build.exited;

  if (exitCode !== 0 && !signal.aborted) {
    throw new Error(`the web build exited with code ${exitCode}`);
  }
}

function startChild(children: Set<Subprocess>, spec: StackChild): void {
  const child = Bun.spawn([...spec.command], {
    cwd: spec.cwd ?? repoRoot,

    // production runs every process in UTC, and a `timestamp without time zone` column reads back
    // shifted in any other zone
    env: {
      PATH: process.env['PATH'] ?? '',
      HOME: process.env['HOME'] ?? '',
      TZ: 'UTC',
      ...spec.env,
    },
    stdout: 'pipe',
    stderr: 'pipe',
  });

  for (const output of [child.stdout, child.stderr]) {
    ignoreRejection(copyOutput(spec.name, output), 'a lost log line never stops the stack');
  }

  children.add(child);
}

// every child's output goes to this process's stderr, which the run keeps as the app's log
async function copyOutput(name: string, output: ReadableStream<Uint8Array>): Promise<void> {
  const decoder = new TextDecoder();

  for await (const chunk of output) {
    for (const line of decoder.decode(chunk, { stream: true }).split('\n')) {
      if (line !== '') {
        process.stderr.write(`[${name}] ${line}\n`);
      }
    }
  }
}

const healthPollMs = 250;

async function waitForHealthy(url: string, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    const response = await toSettledResult(fetch(url, { signal }));

    if (response.status === 'fulfilled' && response.value.ok) {
      return;
    }

    await Bun.sleep(healthPollMs);
  }
}

function waitForAbort(signal: AbortSignal): Promise<void> {
  const aborted = Promise.withResolvers<void>();

  if (signal.aborted) {
    aborted.resolve();
  }

  signal.addEventListener('abort', () => {
    aborted.resolve();
  });

  return aborted.promise;
}

if (import.meta.main) {
  const exitCode = await runLocalStack();

  process.exit(exitCode);
}
