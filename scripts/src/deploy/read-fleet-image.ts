import { runFlyctl } from '../utils/run-flyctl';
import { parseFleetImage } from './parse-fleet-image';
import type { FleetImage } from './types';

export async function readFleetImage(app: string): Promise<FleetImage | null> {
  const stdout = await runFlyctl(['machines', 'list', '--app', app, '--json']);

  return parseFleetImage(JSON.parse(stdout));
}
