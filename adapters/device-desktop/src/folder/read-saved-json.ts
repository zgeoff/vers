import { existsSync, readFileSync } from 'node:fs';
import type { z } from 'zod';

// Null only when there is no such file. It throws for one that it can't read, because the program
// would otherwise start afresh over a save that is still there.
export function readSavedJSON<Value>(path: string, schema: z.ZodType<Value>): Value | null {
  return existsSync(path) ? schema.parse(JSON.parse(readFileSync(path, 'utf8'))) : null;
}
