import type { World } from '../start-world';
import { turn } from '../with-device';

// Returns the fights paid by the time the count is reached, or after 1.5 seconds, for the test to check.
export async function waitForPay(world: World, count: number) {
  const deadline = performance.now() + 1500;

  let paid = await world.scan();

  while (paid.length < count && performance.now() < deadline) {
    await turn();

    paid = await world.scan();
  }

  return paid;
}
