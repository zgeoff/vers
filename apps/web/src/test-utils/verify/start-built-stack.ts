import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import type { E2EOptions } from '../types';

const readySchema = z.object({
  event: z.literal('ready'),
  web: z.url(),
  resend: z.url(),
});

// the first start from images pulls them
const starts = {
  mock: { flag: '--built', limitMs: 20_000 },
  stack: { flag: '--images', limitMs: 180_000 },
};

interface BuiltStack {
  readonly webURL: string;
  readonly resendURL: string;
  readonly stop: () => Promise<void>;
}

// What `bun verify up` starts, over the site that is already built. In the release gate, where the
// code source is the stack, it starts the images that IMAGE_* names. Playwright runs on Node, so the
// stack is a Bun process of its own.
export async function startBuiltStack(codeSource: E2EOptions['codeSource']): Promise<BuiltStack> {
  const start = starts[codeSource];
  const script = join(import.meta.dirname, 'local', 'run-local-stack.ts');
  const stack = spawn('bun', [script, start.flag], { stdio: ['ignore', 'pipe', 'inherit'] });
  const exited = once(stack, 'exit');

  // the caller can stop the stack only once it has started, so a start that hangs ends here
  const startLimit = setTimeout(() => {
    stack.kill('SIGTERM');
  }, start.limitMs);

  try {
    // a stack that fails to start ends its output with no line
    for await (const line of createInterface({ input: stack.stdout })) {
      const ready = readySchema.parse(JSON.parse(line));

      return {
        webURL: ready.web,
        resendURL: ready.resend,
        stop: async () => {
          stack.kill('SIGTERM');

          await exited;

          if (stack.exitCode !== 0) {
            throw new Error('A part of the local stack failed. Its log is above.');
          }
        },
      };
    }
  } finally {
    clearTimeout(startLimit);
  }

  throw new Error('The local stack stopped before it was ready. Its log is above.');
}
