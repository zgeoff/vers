import type { World } from '../start-world';
import { turn } from '../with-device';

// Moves the clock to the game's next retry. Returns the wait, or null when no retry came in 1.5 seconds.
export async function waitForRetry(world: World) {
  const deadline = performance.now() + 1500;
  const from = world.now();

  while (performance.now() < deadline) {
    if (world.advanceRetry()) {
      return world.now() - from;
    }

    await turn();
  }

  return null;
}
