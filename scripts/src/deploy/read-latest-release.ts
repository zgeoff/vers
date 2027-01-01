import { runFlyctl } from '../utils/run-flyctl';
import { pickLatestRelease } from './pick-latest-release';
import type { AppRelease } from './types';

export async function readLatestRelease(app: string): Promise<AppRelease | null> {
  const [releases, machines] = await Promise.all([
    runFlyctl(['releases', '--app', app, '--json']),
    runFlyctl(['machines', 'list', '--app', app, '--json']),
  ]);

  return pickLatestRelease(JSON.parse(releases), JSON.parse(machines));
}
