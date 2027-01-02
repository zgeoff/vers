import type { DeviceOutputs, NoAnswer } from '@vers/device-contract';
import { match } from 'ts-pattern';
import type { DeviceRefusal } from '../../device/types';

export type ChoiceAnswer =
  | DeviceOutputs['prepareGear']
  | DeviceOutputs['releaseGear']
  | DeviceOutputs['writeChoice']
  | NoAnswer;

const TRY_AGAIN = 'That did not go through. Try again.';

// why a change to the avatar wasn't made, and what the player can do about it. Null once it is made
export function formatChoiceFailure(answer: ChoiceAnswer): string | null {
  return (
    match(answer)
      .with({ kind: 'ready' }, { kind: 'saved' }, { kind: 'written' }, () => null)

      // the item is already on its way back to the game
      .with({ kind: 'moved' }, () => null)
      .with({ kind: 'refused' }, (refused) => formatReason(refused.reason))
      .with(
        { kind: 'stopped' },
        { kind: 'cannot-save' },
        () => 'This device could not save the change. Free up storage, then try again.',
      )
      .with({ kind: 'ended' }, { kind: 'no-answer' }, () => TRY_AGAIN)
      .exhaustive()
  );
}

function formatReason(reason: DeviceRefusal): string {
  return match(reason)
    .with(
      'needs-connection',
      () => 'This needs a connection. Only an item that is ready offline can go on without one.',
    )
    .with('not-revealed', () => 'This item is in use or no longer yours. Pick another one.')
    .with(
      'stage-version-differs',
      () => 'The game was updated during this fight. Choose again once the fight ends.',
    )
    .with('update-needed', () => 'This needs newer rules. Connect, then reload to update the game.')
    .with('waiting-for-server', () => 'Your last fights are being checked. Try again after that.')
    .with('other-tab-plays', () => 'The game plays in another tab. Make the change there.')
    .with('signed-out', () => 'Sign in to change this.')
    .with(
      'another-avatar-is-playing',
      'no-avatar-chosen',
      () => 'Another avatar is out on an activity — finish or stop it first.',
    )
    .with(
      'another-fight-is-open',
      'build-differs',
      'malformed',
      'no-time-left',
      'not-reachable',
      'run-at-break',
      'stage-not-open',
      'stage-not-over',
      'unknown-activity',
      () => TRY_AGAIN,
    )
    .exhaustive();
}
