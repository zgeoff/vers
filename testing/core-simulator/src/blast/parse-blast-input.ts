import { z } from 'zod';
import type { BlastInput } from './types';

const seed = z.int().nonnegative().default(1);

const inputSchema = z.union([
  z.strictObject({ seed, runs: z.int().positive().max(100_000) }),
  z.strictObject({ seed, minutes: z.number().positive().max(600) }),
]);

export function parseBlastInput(input: unknown): BlastInput {
  const parsed = inputSchema.parse(input);
  const limit = 'runs' in parsed ? { runs: parsed.runs } : { minutes: parsed.minutes };

  return { seed: parsed.seed, limit };
}
