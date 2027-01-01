import { z } from 'zod';
import { stepSchema } from '../steps/step-schema';
import type { BlastFailure, BlastRun } from './types';

const runSchema = z.object({
  seed: z.int(),
  effects: z.record(z.string(), z.int()),
  failure: z
    .object({
      broke: z.string(),
      when: z.enum(['at-rest', 'crash', 'during-play']),
      steps: z.array(stepSchema),
      detail: z.string(),
    })
    .nullable(),
});

const LIMIT_MS = 120_000;

interface Options {
  // the steps of a seed's run, for a process that ended before it could name them
  readonly collectSteps: (seed: number) => BlastFailure['steps'];
  readonly limitMs?: number;
  readonly args?: ReadonlyArray<string>;
}

// Plays runs in a process of its own, which it starts again after a crash or a run that never ends.
export function createPlayer(path: string, options: Options) {
  const limitMs = options.limitMs ?? LIMIT_MS;
  let child: ReturnType<typeof start> | undefined;

  const stop = () => {
    child?.process.kill('SIGKILL');
    child = undefined;
  };

  return {
    stop,
    async play(seed: number): Promise<BlastRun> {
      child ??= start([path, ...(options.args ?? [])]);

      const current = child;

      current.process.send(seed);

      const late = Promise.withResolvers<'timeout'>();

      const timer = setTimeout(() => {
        late.resolve('timeout');
      }, limitMs);

      const answer = await Promise.race([current.read(), current.process.exited, late.promise]);

      clearTimeout(timer);

      if (typeof answer === 'object') {
        const run = runSchema.parse(answer);

        if (run.failure?.when === 'crash') {
          stop();
        }

        return run;
      }

      stop();

      const detail =
        answer === 'timeout' ? `No end after ${limitMs} ms` : `The process ended with ${answer}`;

      const steps = options.collectSteps(seed);

      return { seed, effects: {}, failure: { broke: 'crash', when: 'crash', steps, detail } };
    },
  };
}

function start(command: ReadonlyArray<string>) {
  let next = Promise.withResolvers<object>();

  const child = Bun.spawn([process.execPath, ...command], {
    // without it, the process gets the environment that this one started with
    env: process.env,
    stdout: 'ignore',
    stderr: 'ignore',
    ipc: (message: object) => {
      next.resolve(message);
    },
  });

  return {
    process: child,
    read: async () => {
      const message = await next.promise;

      next = Promise.withResolvers<object>();

      return message;
    },
  };
}
