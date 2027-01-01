import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir, userInfo } from 'node:os';
import { join } from 'node:path';
import { ignoreRejection, toSettledResult } from '@zgeoff/std';
import type { Subprocess } from 'bun';
import { buildServiceFile } from './build-service-file';
import { buildServiceEnvs, buildWebEnv, stackServiceNames } from './build-stack-env';
import { collectImageChildren } from './collect-image-children';
import { createStackKeys } from './create-stack-keys';
import { readFreePorts } from './read-free-port';
import type { StackChild, StackPorts } from './types';

const repoRoot = join(import.meta.dir, '..', '..', '..', '..', '..', '..');
const webRoot = join(repoRoot, 'apps', 'web');

export interface StackChildContext {
  readonly dataDirectory: string;
  readonly ports: StackPorts;
}

export interface LocalStackParts {
  readonly stopGraceMs: number;
  readonly runBuild: (signal: AbortSignal) => Promise<void>;
  readonly readChildren: (context: StackChildContext) => Promise<ReadonlyArray<StackChild>>;
}

export const localStackParts: LocalStackParts = {
  // under wringer's 5 s grace, so a child that ignores SIGTERM dies before wringer kills this
  // process
  stopGraceMs: 3000,
  runBuild: runStackBuild,
  readChildren: readStackChildren,
};

// the same stack from the images that IMAGE_* names, such as the ones a release is about to ship
const imageStackParts: LocalStackParts = {
  // killing the docker command leaves its container running, so each one gets longer to stop
  stopGraceMs: 10_000,
  runBuild: () => Promise.resolve(),
  readChildren: async (context) => {
    const children = await readStackChildren(context);

    const user = userInfo();

    return collectImageChildren(children, {
      dataDirectory: context.dataDirectory,
      environment: process.env,
      user: `${user.uid}:${user.gid}`,
    });
  },
};

export async function runLocalStack(parts: LocalStackParts): Promise<number> {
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
    process.stderr.write(`verify local: the stack failed: ${String(error)}\n`);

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

// turbo restores the web build from its cache when no input changed. The game's codegen writes the
// rules and the content that its service starts with.
async function runStackBuild(signal: AbortSignal): Promise<void> {
  const build = Bun.spawn(
    ['bunx', 'turbo', 'run', '@vers/web#build', '@vers/game#codegen', '--output-logs=errors-only'],
    {
      cwd: repoRoot,
      stdout: 'ignore',
      stderr: 'inherit',
      signal,
    },
  );

  const exitCode = await build.exited;

  if (exitCode !== 0 && !signal.aborted) {
    throw new Error(`the build exited with code ${exitCode}`);
  }
}

async function readStackChildren(context: StackChildContext): Promise<ReadonlyArray<StackChild>> {
  const ports = context.ports;

  const keys = await createStackKeys();
  const stackEnvText = await Bun.file(join(webRoot, 'stack.env')).text();

  const serviceEnvs = buildServiceEnvs({
    ports,
    keys,
    stackEnvText,
    dataDirectory: context.dataDirectory,
  });

  const services = stackServiceNames.map((service): StackChild => {
    const entry = service === 'accounts' ? 'serve.ts' : 'main.ts';

    return {
      name: service,
      command: ['bun', '--no-env-file', join(repoRoot, 'services', service, 'src', entry)],
      env: serviceEnvs[service],
      healthURL: `http://127.0.0.1:${ports.services[service]}/health`,
    };
  });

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
      env: buildWebEnv({ ports, keys, stackEnvText }),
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

  cleanup.defer(() => rm(dataDirectory, { recursive: true, force: true }));

  // the cleanup runs last in, first out, so the children stop before their files go. They stop
  // together, inside the grace wringer gives before its SIGKILL.
  const children = new Set<Subprocess>();

  cleanup.defer(async () => {
    await Promise.all([...children].map((child) => stopChild(child, parts.stopGraceMs)));
  });

  await parts.runBuild(signal);

  if (signal.aborted) {
    return;
  }

  const stackChildren = await parts.readChildren({ dataDirectory, ports });

  const running = stackChildren.map((spec) => ({ spec, child: startChild(children, spec) }));

  await Promise.all(running.map((part) => waitForHealthy(part.child, part.spec, signal)));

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
    accountsFile: buildServiceFile(dataDirectory, 'accounts'),
    featuresFile: buildServiceFile(dataDirectory, 'features'),
    gameFile: buildServiceFile(dataDirectory, 'game'),
    ...Object.fromEntries(serviceEndpoints),
    startMs: String(startMs),
  });

  process.stdout.write(`${ready}\n`);

  // the stack ends when a part of it does, so a run never passes over a service that crashed
  await Promise.race([
    waitForAbort(signal),
    ...running.map((part) => waitForCrash(part.child, part.spec, signal)),
  ]);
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
      features: takePort(),
      game: takePort(),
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

function startChild(children: Set<Subprocess>, spec: StackChild): Subprocess {
  const child = Bun.spawn([...spec.command], {
    cwd: spec.cwd ?? repoRoot,

    // production runs every process in UTC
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

  return child;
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

async function waitForHealthy(
  child: Subprocess,
  spec: StackChild,
  signal: AbortSignal,
): Promise<void> {
  while (!signal.aborted) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`${spec.name} stopped before it answered ${spec.healthURL}`);
    }

    const response = await toSettledResult(fetch(spec.healthURL, { signal }));

    if (response.status === 'fulfilled' && response.value.ok) {
      return;
    }

    await Bun.sleep(healthPollMs);
  }

  process.stderr.write(`verify local: ${spec.name} never answered ${spec.healthURL}\n`);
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

async function waitForCrash(
  child: Subprocess,
  spec: StackChild,
  signal: AbortSignal,
): Promise<void> {
  const exitCode = await child.exited;

  if (!signal.aborted) {
    throw new Error(`${spec.name} stopped with code ${exitCode} while the stack was up`);
  }
}

if (import.meta.main) {
  // the browser tests serve the build that turbo made for them, and a second one would replace it
  const isBuilt = process.argv.includes('--built');

  const parts = process.argv.includes('--images')
    ? imageStackParts
    : { ...localStackParts, ...(isBuilt && { runBuild: () => Promise.resolve() }) };

  const exitCode = await runLocalStack(parts);

  process.exit(exitCode);
}
