import { match } from 'ts-pattern';
import type { DeviceRefusal } from '../../device/types';

// What the player can do about a start that the device refused. Null when only another try can tell.
export function formatRefusal(reason: DeviceRefusal): string | null {
  return match(reason)
    .with('needs-connection', () => 'Connect to the network to resume play on this device.')
    .with('no-time-left', () => 'Progress is paused — reconnect to continue.')
    .with('update-needed', () => 'This game needs newer rules. Connect, then reload to update it.')
    .with(
      'waiting-for-server',
      () => 'Your last fights are being checked. Play goes on after that.',
    )
    .with('other-tab-plays', () => 'The game plays in another tab.')
    .with('signed-out', () => 'Sign in to play.')
    .with(
      'another-avatar-is-playing',
      () => 'Another avatar is out on an activity — finish or stop it first.',
    )
    .with('not-reachable', 'not-revealed', () => 'Clear a node beside this one first.')
    .with('run-at-break', () => 'Your run waits between two stages. Go on with it or end it first.')
    .with(
      'another-fight-is-open',
      'build-differs',
      'malformed',
      'no-avatar-chosen',
      'stage-not-open',
      'stage-not-over',
      'stage-version-differs',
      'unknown-activity',
      () => null,
    )
    .exhaustive();
}
