import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { z } from 'zod';

const readySchema = z.object({
  event: z.literal('ready'),
  web: z.url(),
  resend: z.url(),
});

const startLimitMs = 20_000;

interface BuiltStack {
  readonly webURL: string;
  readonly resendURL: string;
  readonly stop: () => Promise<void>;
}

// What `bun verify up` starts, over the site that is already built. Playwright runs on Node, so the
// stack is a Bun process of its own.
export async function startBuiltStack(): Promise<BuiltStack> {
  const stack = spawn(
    'bun',
    [join(import.meta.dirname, 'local', 'run-local-stack.ts'), '--built'],
    {
      stdio: ['ignore', 'pipe', 'inherit'],
    },
  );

  const exited = once(stack, 'exit');

  // the caller can stop the stack only once it has started, so a start that hangs ends here
  const startLimit = setTimeout(() => {
    stack.kill('SIGTERM');
  }, startLimitMs);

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
        },
      };
    }
  } finally {
    clearTimeout(startLimit);
  }

  throw new Error('The local stack stopped before it was ready. Its log is above.');
}
