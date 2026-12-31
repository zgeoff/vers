import type { World } from '../start-world';
import { waitForRetry } from './wait-for-retry';

// Moves the clock through the game's next retries, and stops early when one doesn't come.
export async function waitForRetries(world: World, count: number) {
  const waits: Array<number | null> = [];

  while (waits.length < count && !waits.includes(null)) {
    const wait = await waitForRetry(world);

    waits.push(wait);
  }

  return waits;
}
