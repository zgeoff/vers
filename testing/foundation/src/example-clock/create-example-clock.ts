import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

interface ExampleClock {
  readonly now: () => number;
}

// The clock that the processes of one trial share. A file in the trial's folder can stop it at a
// time, and another can move it on.
export function createExampleClock(directory: string): ExampleClock {
  const stoppedPath = join(directory, 'example-time');
  const passedPath = join(directory, 'example-time-passed');

  return {
    now: () => (readNumber(stoppedPath) ?? Date.now()) + (readNumber(passedPath) ?? 0),
  };
}

function readNumber(path: string): number | null {
  return existsSync(path) ? Number(readFileSync(path, 'utf8')) : null;
}
