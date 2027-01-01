import type { World } from '../../start-world';
import { until } from '../../with-device';

// Waits until the services have told an agent of this many faults since the world began.
export function waitForFaults(world: World, count: number) {
  return until(() => world.faults.length >= count);
}
