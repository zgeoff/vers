import { join } from 'node:path';
import { match } from 'ts-pattern';
import { childMessage } from './types';
import type { ParentMessage, ServiceName } from './types';

const READY_MS = 20_000;

interface Setup {
  readonly service: ServiceName;
  readonly env: Readonly<Record<string, string>>;
  readonly clockPath: string;

  // what the process draws its random bytes from
  readonly draws: string;
  readonly schedule: (fire: () => void, delayMs: number) => () => void;
  readonly reportFault: (message: string) => void;

  // called once, when the process ended and nobody here ended it
  readonly reportDeath: (signal: string | number | null) => void;
}

// Starts one service as a process, and passes its timers to the simulated clock.
export async function launchService(setup: Setup) {
  const ready = Promise.withResolvers<string>();

  const timers = new Map<number, () => void>();

  let isStopping = false;

  const send = (message: ParentMessage) => {
    if (child.exitCode === null && child.signalCode === null) {
      child.send(message);
    }
  };

  const receive = (message: unknown) => {
    match(childMessage.parse(message))
      .with({ kind: 'ready' }, (sent) => {
        ready.resolve(sent.url);
      })
      .with({ kind: 'timer' }, (sent) => {
        const cancel = setup.schedule(() => {
          timers.delete(sent.id);

          send({ kind: 'fire', id: sent.id });
        }, sent.delayMs);

        timers.set(sent.id, cancel);
      })
      .with({ kind: 'cancel' }, (sent) => {
        timers.get(sent.id)?.();
        timers.delete(sent.id);
      })
      .with({ kind: 'fault' }, (sent) => {
        setup.reportFault(sent.message);
      })
      .exhaustive();
  };

  const child = Bun.spawn(
    [
      process.execPath,
      '--no-env-file',
      join(import.meta.dir, 'run-service.ts'),
      setup.service,
      setup.clockPath,
      setup.draws,
    ],
    { env: setup.env, stdin: 'ignore', stdout: 'ignore', stderr: 'pipe', ipc: receive },
  );

  const errors = new Response(child.stderr).text();

  const waitForEnd = async () => {
    await child.exited;

    if (!isStopping) {
      isStopping = true;

      setup.reportDeath(child.signalCode);
    }
  };

  const ended = waitForEnd();

  const stop = async () => {
    isStopping = true;

    child.kill('SIGKILL');

    await child.exited;
  };

  const url = await Promise.race([
    ready.promise,
    ended.then(() => null),
    Bun.sleep(READY_MS).then(() => null),
  ]);

  if (url === null) {
    const end = child.exitCode ?? child.signalCode ?? 'still running';

    await stop();

    const detail = await errors;

    throw new Error(`The ${setup.service} process never started (${end}): ${detail}`);
  }

  return {
    stop,

    // the process ends itself before its save of this number
    arm: (saves: number) => {
      send({ kind: 'arm', saves });
    },

    // null when the process ended before it answered
    async send(request: Request) {
      const address = new URL(request.url);

      const body = request.body === null ? null : await request.arrayBuffer();

      try {
        const reply = await fetch(new URL(`${address.pathname}${address.search}`, url), {
          method: request.method,
          headers: request.headers,
          body,
          keepalive: false,
          redirect: 'error',
        });

        const content = await reply.arrayBuffer();

        return new Response(content, {
          status: reply.status,
          headers: Object.fromEntries(reply.headers),
        });
      } catch (error) {
        const hasEnded = await Promise.race([
          ended.then(() => true),
          Bun.sleep(1000).then(() => false),
        ]);

        if (hasEnded) {
          return null;
        }

        throw error;
      }
    },
  };
}
