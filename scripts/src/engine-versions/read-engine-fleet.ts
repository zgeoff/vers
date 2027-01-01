import { parseAppState } from '../deploy/parse-app-state';
import { parseFleetImage } from '../deploy/parse-fleet-image';
import type { FleetImage } from '../deploy/types';
import { runFlyctl } from '../utils/run-flyctl';

interface EngineFleet {
  readonly deployedSHA: string | null;
  readonly image: FleetImage | null;
}

// one listing answers both, because a release between two listings would pair the commit of one
// release with the image of the next
export async function readEngineFleet(app: string): Promise<EngineFleet> {
  const stdout = await runFlyctl(['machines', 'list', '--app', app, '--json']);

  const machines: unknown = JSON.parse(stdout);

  return {
    deployedSHA: parseAppState(machines).deployedSHA,
    image: parseFleetImage(machines),
  };
}
