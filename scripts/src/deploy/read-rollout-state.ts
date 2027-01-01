import { runFlyctl } from '../utils/run-flyctl';
import { parseAppState } from './parse-app-state';
import { pickLatestRelease } from './pick-latest-release';
import type { AppRelease, AppState } from './types';

interface RolloutState {
  readonly fleet: AppState;
  readonly previous: AppRelease | null;
}

export async function readRolloutState(app: string): Promise<RolloutState> {
  const [releases, listing] = await Promise.all([
    runFlyctl(['releases', '--app', app, '--json']),
    runFlyctl(['machines', 'list', '--app', app, '--json']),
  ]);

  const machines: unknown = JSON.parse(listing);

  return {
    fleet: parseAppState(machines),
    previous: pickLatestRelease(JSON.parse(releases), machines),
  };
}
