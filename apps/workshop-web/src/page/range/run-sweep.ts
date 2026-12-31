import type { SweepAnswer, SweepInput } from '@vers/workshop-contract';
import { startFightClient } from '../start-fight-client';

// A sweep can play 200,000 fights. It gets a worker of its own, so the other figures never wait for
// it, and a range that nobody looks at any more stops at once.
export async function runSweep(input: SweepInput, signal: AbortSignal): Promise<SweepAnswer> {
  const fights = startFightClient();

  try {
    return await fights.calls.sweep(input, { signal });
  } finally {
    fights.stop();
  }
}
