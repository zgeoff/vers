import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// moves on the clock that the processes of one trial share
export function passExampleTime(directory: string, passedMs: number): void {
  const path = join(directory, 'example-time-passed');
  const beforeMs = existsSync(path) ? Number(readFileSync(path, 'utf8')) : 0;

  writeFileSync(path, String(beforeMs + passedMs));
}
