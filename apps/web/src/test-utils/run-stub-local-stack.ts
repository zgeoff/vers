import { join } from 'node:path';
import { z } from 'zod';
import { readFreePort } from './verify/local/read-free-port';
import { localStackParts, runLocalStack } from './verify/local/run-local-stack';

const partsSchema = z.object({
  stopGraceMs: z.number().int(),
  heldChildren: z.number().int(),
  failedChildren: z.number().int(),
});

const parts = partsSchema.parse(JSON.parse(process.env['STUB_STACK_PARTS'] ?? '{}'));
const pidDirectory = process.env['STUB_PID_DIRECTORY'] ?? '/tmp';

const exitCode = await runLocalStack({
  ...localStackParts,
  stopGraceMs: parts.stopGraceMs,
  readChildren: () =>
    Promise.resolve([
      ...Array.from({ length: parts.heldChildren }, (_, index) => {
        const port = readFreePort();

        return {
          name: `held-${index}`,
          command: ['bun', join(import.meta.dir, 'run-stub-held-server.ts')],
          env: { STUB_PORT: String(port), STUB_PID_DIRECTORY: pidDirectory },
          healthURL: `http://127.0.0.1:${port}/health`,
        };
      }),
      ...Array.from({ length: parts.failedChildren }, (_, index) => ({
        name: `failed-${index}`,
        command: ['false'],
        env: {},
        healthURL: `http://127.0.0.1:${readFreePort()}/health`,
      })),
    ]),
});

process.exit(exitCode);
